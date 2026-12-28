/** 浏览器半：部署品牌（侧栏）+ 团队任务板（会话头部）+ 公司驾驶舱页签（右栏，R5b）。 */
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { CATALOG_READ_LIMIT, LEDGER_READ_LIMIT } from './contract/read-limits.ts'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { PaneId, TabId } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-agent-team/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-workspace-files/remote'
import type {} from '@deepseek-ai/dsh-commands/remote'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { FloatRectLike } from './contract/float-geometry.ts'
import { registerCompanySlot, type CompanySlotRegistryLike } from './contract/company-slot-register.ts'
import { DreamTeamBrandName, DreamTeamHeroMark, DreamTeamSidebarMark } from './ui/Brand.tsx'
import { COMPANY_PRESET_PICKER_CONFIG, registerCuratedPresetPicker } from './preset-picker/register-curated-preset-picker.ts'
import { registerLayer0SurfaceShadows } from './ux/surface-purification.ts'
import { COMPANY_NS, en, zh } from './locales.ts'
import { startInstanceGuard } from './wiring/instance-guard.ts'
import { installDockTabStripInView } from './wiring/dock-tab-strip-in-view.ts'
import { installSidebarTreeKeyboard } from './wiring/sidebar-tree-keyboard.ts'
import { installNewSessionFocusReturn } from './wiring/new-session-focus-return.ts'
import { createArchiveFallback } from './wiring/session-archive-fallback.ts'
import { createAttentionRegistry } from './contract/attention-registry.ts'
import {
  createMergedAttentionObservable,
  createSwitchableAttentionObservable,
  createSwitchableObservable,
  EMPTY_SHARED_HISTORY,
  type SharedHistorySnapshot,
  type WorkspacesListObservableLike,
  type WorkspacesSnapshotLike,
} from './contract/attention-source.ts'
import { createSessionPageCoalescer, type SessionPageCoalescer } from './contract/attention-history.ts'
import { installAttentionObservers } from './wiring/attention-observers.ts'
import { createCompanyDataPlane, WORKSPACE_TEXT_PATHS } from './contract/company-data-plane.ts'
import { createLeadLookup } from './contract/company-session-adapters.ts'
import { CULTIVATION_CHANGED_EVENT } from './contract/cultivation-actions.ts'
import { createCompanyIdentityStore, type CompanyIdentityStore } from './contract/company-identity.ts'
import { attachLateWorkspacesSubscription, createViewerSeatsStore, type ViewerSeatsStore } from './contract/viewer-seats.ts'
import { isUnknownArray } from '../lib/shared/guards.ts'
import { isRoleId, type RoleId } from '../lib/shared/role-copy.ts'
import { RUN_BUNDLE_PATHS } from '../lib/shared/run-bundle-paths.ts'
import { makeOpenMember } from './wiring/member-navigation.ts'
import { applyTitleSnapshot, titleUpdateFor } from './wiring/title-state.ts'
import { registerCompanyTabs } from './tabs/company-tab-registration.ts'
import { cancelPendingLeadDelivery, listRecentMotionDraftsBounded, prefillPromptToMain, relayMentionToMain } from './tabs/live-matter-desk.tsx'
import { DeliverablesTab } from './tabs/DeliverablesTab.tsx'
import { LedgerTab } from './tabs/LedgerTab.tsx'
import type { WorkspaceTextRead } from './contract/cultivation-data.ts'
import { DELEGATION_TOOL_KEYS } from './wiring/delegation-keys.ts'
import { trackReturnToMain } from './contract/sidebar-right-guard.ts'
import { DelegationCard } from './ui/DelegationCard.tsx'
import globalCss from './ui/global.css?inline'
import { installGlobalStyles } from './contract/global-style-mount.ts'
import { clearConversationPaneRoles, syncConversationPaneRole } from './contract/pane-role.ts'
import {
  conversationPanes,
  UPSTREAM_CLIENT_LOCALE_KEYS,
  UPSTREAM_CLIENT_SLOTS,
  UPSTREAM_DOM_ANCHORS,
} from './contract/dom-anchors.ts'
import { createStartupStore, type StartupStore } from './contract/startup-store.ts'
import { createStartupHandlers } from './startup/startup-handlers.ts'
import { StrategyButton } from './startup/StrategyButton.tsx'
import { StrategyPanel } from './startup/StrategyPanel.tsx'
import { CultivationBoard } from './cultivation/CultivationBoard.tsx'
import { registerCommandScopeHint } from './startup/CommandScopeHint.tsx'
import { createErrorRelay, ERROR_RING_KEY, installErrorCapture, type ClientErrorEntry, type ErrorCaptureTarget, type ErrorRing } from './wiring/error-ring.ts'
import { ROLE_SHORT, RoleBadge, readPresetFromSnapshot, readPresetOf, sessionTitleOf, type RoleBadgeSourceFace } from './contract/RoleBadge.tsx'
import { TeamToolCard } from './ui/TeamToolCard.tsx'
import { TEAM_TOOL_KEYS } from './contract/team-tool-keys.ts'
import { createHubSubViewStore, type HubSubViewStore } from './contract/hub-subview-store.ts'
import { openSplitPreset, openSubagentAside } from './ux/company-triggers-shortcuts.ts'
import { registerSubagentChatTitle } from './ux/subagent-chat-title.tsx'
import { registerWaveS1Ux } from './ux/register-s1-ux.ts'
import { registerWaveS2Ux } from './ux/register-s2-ux.ts'
import { registerWaveS3Ux } from './ux/register-s3-ux.ts'
import { registerWaveS4Ux } from './ux/register-s4-ux.ts'
import { registerCompanyUserText } from './ux/company-user-text.tsx'
import { companyRoleAddress } from './contract/resource-addresses.ts'
import { makeMotionCheckRunner, makeMotionResourceReaders, registerCompanyResources } from './ux/company-resources.tsx'
import { registerSessionChrome } from './ux/session-chrome.tsx'
import { createDeliverablesFocusStore, type DeliverablesFocusStore } from './contract/deliverables-focus-store.ts'
import { openOnSessionSurface } from './contract/sidebar-right-guard.ts'
import { sessionFileAddress } from '../lib/deliverables/deliverables-address.ts'
import { createComposeIntentStore, type ComposeIntentStore } from './contract/compose-intent-store.ts'
import { archivedSessionIdsFromContext, hasActiveCompanySession, pickCompanySessionTarget, resolveRootSessionId, safeCompanyWorkspaceId, type TargetSessionRowLike, type TargetWorkspacesSnapshotLike } from './contract/workspace-text.ts'
import { createCompanyToastSource, type CompanyToastSource } from './ux/company-toast.tsx'
import { createInlineCoachingStore } from './ux/inline-coaching-overlay.tsx'
import {
  clearHiddenWorkshopSidebarRows,
  isEmbeddedWorkshopSession,
  isWorkshopSessionTitle,
  readStoredWorkshopSessionIds,
  syncHiddenWorkshopSidebarRows,
} from './contract/workshop-sessions.ts'

/** Required services: the slot registry plus the remote namespace we read. */
export const inject = ['slots', 'remote', 'sessions', 'locale']

/**
 * 本包 client 面登记四处：委派工具卡（R3）、部署品牌、会话头部任务板、公司驾驶舱页签（R5b）。
 *
 * 团队态来源：DSH 0.2.2 起 `agent-team` 由 base 内置提供 `agentTeam` 投影，`ui-agent-team` 在
 * cordis.patch.yml 声明禁用，客户端直接从 sessions store 读 `agentTeam` + `subagentCatalog` v3。
 * 自己 `$mount` 生成的 Team Remote——本入口**不再重复挂**。同一描述符挂第二次会在 client
 * api 抛 "already mounted"，把整个 Web UI 砖在 BootPage 错误屏（postmortem 0003）。
 * 90ce2f1 "官方模块在本构建形态挂不上"的前提已证伪：`dsh.client.inject` 不排 Cordis 激活，
 * 但它是浏览器模块 factory 的依赖边（vendor `packages/client/modules` 的 `arriveGraphRow`）；
 * `ui-primitives` 是 shell 预置的 baseline 模块（vendor `packages/client/web/src/platform.ts` 的 `PLATFORM_MODULES`）。
 * 任务板与品牌槽读 Lead 的 `agentTeam` 投影（0.1.7 起 team 态不走 RPC）：fiber 等官方挂载完成才注册；
 * 官方缺席时本贡献保持 PENDING（板不出现），不会崩。host 的 `client-readiness` 会在 3 秒后点名
 * 缺失的 client module，`/company-diagnostics` 可现查；不是无声吞掉。
 * **委派工具卡只依赖 `slots`**（它渲染的是 call/result 切片，不读团队状态），所以单独 inject——
 * 别让它被 team remote 的缺席拖住。
 * **驾驶舱页签（R5b）**另需 `sidebarRightTabs` 服务（`ui-sidebar-right` 的 tab 注册面）；
 * 行数据与任务板同走 slot props 的 `useSessions` 座位读 `agentTeam` 投影（升 0.1.7 时由 `remote.agentTeams.view` 改判）。
 * @param ctx - Client root context.
 */

function workspacesListOf(ctx: unknown): {
  readonly getSnapshot?: () => TargetWorkspacesSnapshotLike
  readonly subscribe?: (listener: () => void) => () => void
} | undefined {
  const ws = (ctx as { get?: (name: string) => unknown } | undefined)?.get?.('workspaces') as {
    readonly list?: {
      readonly getSnapshot?: () => TargetWorkspacesSnapshotLike
      readonly subscribe?: (listener: () => void) => () => void
    }
  } | undefined
  return ws?.list
}

/** 从 `sessions.list` 快照中取当前主视图会话（无 mainView 保留时返回 undefined）。 */
function mainViewSession<T extends { readonly retainedBy?: { readonly mainView?: number } }>(
  byId: Readonly<Record<string, T | undefined>>,
): T | undefined {
  return Object.values(byId).find((s): s is T => s !== undefined && (s.retainedBy?.mainView ?? 0) > 0)
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  try {
    return JSON.stringify(error)
  } catch (error: unknown) {
    // intentional-fallback: non-serializable error value falls back to placeholder
    return error instanceof Error ? error.message : 'unknown error'
  }
}

export function apply(ctx: ClientContext): Promise<void> {
  // typed zh/en 字典：先注册再登记任何带 locale 的槽，避免首帧显示 key。
  ctx.effect(() => ctx.locale.register(COMPANY_NS, { zh, en }), 'company: dictionaries')

  // BUG-603：按单次插件挂载生命周期隔离主输入框异步投递取消令牌，避免内联回调失配与 HMR 定时器泄漏。
  const leadComposerDeliveryScope: object = {}
  ctx.effect(() => () => { cancelPendingLeadDelivery(leadComposerDeliveryScope) }, 'company: cancel lead composer deliveries')

  // 全局 CSS 与 fiber 同寿命；组件 CSS Modules 通过 lightningcss 随插件卸载。
  ctx.effect(() => installGlobalStyles(globalCss), 'company: global styles')

  // 浏览器侧错误环（R3-03）：error / unhandledrejection / console.error 进 `window.__DSH_COMPANY_ERRORS__`，
  // 由真页面探针（cdp-probe / ui-scene-smoke）读进 verdict 与证据目录；有当前会话时再经
  // /company-diagnostics 追加到 $DSH_HOME/logs/company-client-errors.log（agent 可 read；仍不写会话事件）。
  const errorReporter: { current?: ((entry: ClientErrorEntry) => void) | undefined } = {}
  ctx.effect(() => installErrorCapture(window as unknown as ErrorCaptureTarget, undefined, (entry) => { errorReporter.current?.(entry) }))

  // 多实例探活横幅（卡②，2026-10-10 拍板：警告横幅）：同一浏览器多实例并存 = 静默互踩
  // （E2 实证）⇒ localStorage 心跳互见即挂横幅。纯 DOM、无服务依赖，apply 即启。
  // 探活的清理函数挂 fiber（effect 惯例）：卸载/重载时移除心跳、横幅与定时器，不泄漏。
  ctx.effect(() => startInstanceGuard(document, ctx.locale.bind(COMPANY_NS), fn => ctx.on('locale/change', fn)))

  // vendor 客户端缺口的包内降级（vendor 边界与退役条件 = docs/contracts/client-ui.md §3）：
  // BUG-569 右栏页签条只在「活动页签变化」时滚入视野，容器收窄后活动 chip 被裁出可视区。
  ctx.effect(() => installDockTabStripInView(document), 'company: tab strip geometry response')
  // BUG-570 侧栏工作区/会话树与搜索结果行没有 tabindex / 按键语义，纯键盘不可达。
  ctx.effect(() => installSidebarTreeKeyboard(document, {
    searchPlaceholder: () => ctx.locale.bind('workspace')(UPSTREAM_CLIENT_LOCALE_KEYS.searchPlaceholder),
  }), 'company: sidebar tree keyboard')

  // BUG-572 空白会话上点「新会话」是 no-op，焦点留在按钮上，随后键入被静默丢弃。
  ctx.inject(['sessions'], (scoped) => {
    scoped.effect(() => installNewSessionFocusReturn(document, {
      win: window,
      newSessionLabel: () => scoped.locale.bind('sidebar')(UPSTREAM_CLIENT_LOCALE_KEYS.sessionNewLabel),
      workspaceNewSessionLabel: (name: string) => scoped.locale.bind('workspace')(UPSTREAM_CLIENT_LOCALE_KEYS.newSessionAria, { name }),
      currentSession: () => mainViewSession(scoped.sessions.list.getSnapshot().byId)?.id,
      focusComposer: (sessionId) => {
        const binding = scoped.sessions.binding(sessionId as SessionId)
        const input = binding?.ctx.get('conversation')?.input
        if (binding === undefined || input === undefined) return false
        input.for(binding.ctx).focus()
        return true
      },
    }), 'company: new-session focus return')
  })

  registerTitle(ctx)

  // 浏览器错误 → host 诊断文件：条目进有界队列，有当前会话就按 1s 节流送、没有就等会话出现再送
  // （2026-11-03 第六轮 D6：旧实现「无会话 / 节流窗口内」直接丢条目，首屏错误永远没有盘上证据）。
  ctx.inject(['sessions', 'remote.commands'], (scoped) => {
    const list = scoped.sessions.list
    let reporterWarned = false
    let diagnosticsUnregistered = false
    const relay = createErrorRelay({
      currentSessionId: () => mainViewSession(list.getSnapshot().byId)?.id,
      send: async (sessionId, entry) => {
        if (diagnosticsUnregistered) return
        const res = await scoped.remote.commands.execute(sessionId, `/company-diagnostics client-error ${encodeURIComponent(JSON.stringify(entry))}`, [])
        // 生产环境 /company-diagnostics 未注册时 CommandRuntime 返回 `{ ok: true, value: undefined }`；
        // 首次识别后立刻停止空转 RPC（保留浏览器 __DSH_COMPANY_ERRORS__ 环形缓冲）。
        if (res.ok && res.value === undefined) {
          diagnosticsUnregistered = true
        }
      },
      // 落盘失败不再静默：只喊一次（console.warn 不进错误环，避免自激），开发者能在页面上看到。
      onSendError: (error) => {
        if (reporterWarned) return
        reporterWarned = true
        console.warn(`[company] diagnostics write failed (errors kept in __DSH_COMPANY_ERRORS__): ${errorText(error)}`)
      },
    })
    // 会话出现/切换时补送队列里排着的条目（首屏报错 → 开会话后仍能落盘）。
    const unsubscribe = list.subscribe(() => { relay.flush() })
    errorReporter.current = (entry) => { relay.push(entry) }
    scoped.effect(() => () => {
      errorReporter.current = undefined
      unsubscribe()
      relay.dispose()
    })
  })

  // 驾驶舱①·「待办」：挂起项登记处（apply 闭包内创建——client 纪律禁模块级单例）。
  // 观察者写入 / 页签读取共享同一实例。
  const attention = createAttentionRegistry()
  const hubStore = createHubSubViewStore()
  const startupStore = createStartupStore()
  const identityStore = createCompanyIdentityStore()
  const viewerSeatsStore = createViewerSeatsStore()
  const deliverablesFocusStore = createDeliverablesFocusStore()
  const composeIntentStore = createComposeIntentStore()
  // 全局 Toast 由 S1 与 S3 共享（S3 的 565 引导/打开失败回执与 S1 同一条通道）。
  const s1ToastSource = createCompanyToastSource()
  const inlineCoachingStore = createInlineCoachingStore()

  // 驾驶舱①·远端事件观察者（跨会话、实时）：user-questions/request（待答问询）与
  // approval/request（待批审批；切片二落地前不会触发，管线先行）。⚠ 只登记、**永远委托**
  // （next()）——本监听者是观察者不是应答者，真应答走官方 ui-user-questions / ui-approval
  // 的 waterfall；this = 事件归属 owner ctx，scopeOf → 发起会话（同款 ui-approval 手法）。
  installAttentionObservers(ctx, attention)

  registerToolCards(ctx)

  registerSidebarIdentity(ctx, identityStore, viewerSeatsStore)

  const isErrorRing = (value: unknown): value is Pick<ErrorRing, 'push'> => (
    value !== null && typeof value === 'object' && 'push' in value && typeof value.push === 'function'
  )
  registerCuratedPresetPicker(ctx, COMPANY_PRESET_PICKER_CONFIG, {
    onComposedError: (error, sessionId) => {
      const entry: ClientErrorEntry = {
        kind: 'error',
        message: `preset-picker composed(${sessionId}): ${error instanceof Error ? error.message : String(error)}`,
        at: Date.now(),
      }
      const ring: unknown = Reflect.get(window, ERROR_RING_KEY)
      if (isErrorRing(ring)) {
        ring.push(entry)
      } else if (errorReporter.current !== undefined) {
        errorReporter.current(entry)
      } else {
        console.warn(`[company] ${entry.message}`)
      }
    },
  })
  registerLayer0SurfaceShadows(ctx)

  // BUG-404 + BUG-438：顶栏/侧栏角标、HQ 与输入框状态胶囊共享「活体 + 跨会话历史重建」合并待办源（同步过滤归档会话）。
  const pageHistoryCoalescer = createSessionPageCoalescer()
  const sharePageHistory = pageHistoryCoalescer.wrap
  ctx.inject(['remote.session'], (scoped) => {
    scoped.effect(() => () => { pageHistoryCoalescer.clear() })
  })
  const switchableAttention = createSwitchableAttentionObservable({
    getSnapshot: () => attention.snapshot(),
    subscribe: listener => attention.subscribe(listener),
  })
  const switchableHistory = createSwitchableObservable<SharedHistorySnapshot>({
    getSnapshot: () => EMPTY_SHARED_HISTORY,
    subscribe: () => () => {},
  })

  const s3 = registerWaveS3Ux(ctx, {
    attention,
    startupStore,
    createStartupHandlers,
    hqViews: {
      CultivationBoard,
      StrategyPanel,
      DeliverablesTab,
      LedgerTab,
    },
    composeIntentStore,
    deliverablesFocusStore,
    inlineCoachingStore,
    viewerSeatsStore,
    toastSource: s1ToastSource,
    sharePageHistory,
    sharedHistory: switchableHistory,
  })

  registerCompanyTabsWiring(ctx, attention, hubStore, startupStore, deliverablesFocusStore, () => {
    s3.openHq('strategy', { focus: 'strategy-panel' })
  }, leadComposerDeliveryScope, sharePageHistory, switchableHistory)

  const emptyWorkspacesList: WorkspacesListObservableLike = {
    getSnapshot: () => ({ archivedSessionIds: [] }),
    subscribe: () => () => {},
  }
  const switchableWorkspaces = createSwitchableObservable<WorkspacesSnapshotLike>(emptyWorkspacesList)
  ctx.inject(['workspaces'], (scoped) => {
    const ws = (scoped as unknown as { readonly workspaces?: { readonly list?: WorkspacesListObservableLike } }).workspaces
    const wsList = ws?.list
    if (wsList === undefined) return
    scoped.effect(() => switchableWorkspaces.attach(wsList))
  })

  // BUG-573：归档当前会话会清空选中（撤销也不恢复选中与置顶）。按公开快照补齐
  // 「同工作区下一条」落点与撤销恢复；用户自己切换会话时不抢选中。
  ctx.inject(['sessions', 'workspaces', 'uiWorkspace'], (scoped) => {
    const fallback = createArchiveFallback({
      readSessions: () => Object.values(scoped.sessions.list.getSnapshot().byId),
      readWorkspaces: () => scoped.workspaces.list.getSnapshot(),
      isHiddenSession: row => isWorkshopSessionTitle(row.title)
        || isWorkshopSessionTitle(row.displayTitle)
        || readStoredWorkshopSessionIds().includes(row.id),
      openSession: (sessionId) => { scoped.uiWorkspace.openSession(sessionId as SessionId) },
      pinSession: (sessionId) => {
        void scoped.uiWorkspace.pinSession(sessionId as SessionId).catch((error: unknown) => {
          console.warn(`[company] archive undo: pin restore failed (${String(error)})`)
        })
      },
    })
    let scheduled = false
    let disposed = false
    let timer: number | undefined
    const schedule = (): void => {
      if (scheduled || disposed) return
      scheduled = true
      timer = window.setTimeout(() => {
        scheduled = false
        timer = undefined
        // fiber 已卸载：快照订阅已退，这一拍只是排队中的尾音。
        if (disposed) return
        fallback.observe()
      }, 0)
    }
    scoped.effect(() => {
      const offSessions = scoped.sessions.list.subscribe(schedule)
      const offWorkspaces = scoped.workspaces.list.subscribe(schedule)
      return () => {
        disposed = true
        if (timer !== undefined) window.clearTimeout(timer)
        offSessions()
        offWorkspaces()
      }
    }, 'company: archive fallback and undo restore')
  })
  ctx.inject(['sessions', 'remote.session'], (scoped) => {
    const page = scoped.remote.session.page
    if (typeof page !== 'function') return
    scoped.effect(() => {
      const merged = createMergedAttentionObservable({
        attention,
        sessionsList: scoped.sessions.list,
        workspacesList: switchableWorkspaces,
        pageHistory: sharePageHistory(page),
      })
      const detach = switchableAttention.attach(merged.observable)
      const detachHistory = switchableHistory.attach(merged.historyObservable)
      return () => {
        detachHistory()
        detach()
        merged.dispose()
      }
    })
  })

  registerWaveS1Ux(ctx, {
    attention,
    attentionObservable: switchableAttention,
    hubStore,
    composeIntentStore,
    deliverablesFocusStore,
    inlineCoachingStore,
    viewerSeatsStore,
    toastSource: s1ToastSource,
    openHq: (section, options) => { s3.openHq(section, options) },
  })

  // 经显式 ctx.inject(['sessions', 'remote.workspaceFiles', 'remote.session']) 接入读盘器，
  // 严禁在根 ctx 上直接读 remote.workspaceFiles（Cordis traceable proxy 缺 inject 会同步抛错）。
  let liveGuideCatalogReader: ((sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>) | undefined
  ctx.inject(['sessions', 'remote.workspaceFiles', 'remote.session'], (scoped) => {
    const dataPlane = createCompanyDataPlane(scoped)
    const reader = dataPlane.readWorkspaceText(WORKSPACE_TEXT_PATHS.catalog, CATALOG_READ_LIMIT)
    liveGuideCatalogReader = reader
    scoped.effect(() => () => {
      if (liveGuideCatalogReader === reader) liveGuideCatalogReader = undefined
    }, 'company: guide catalog reader')
  })

  registerWaveS2Ux(ctx, {
    hubStore,
    attentionObservable: switchableAttention,
    identityStore,
    openHq: (section) => { s3.openHq(section) },
    readCatalog: (sessionId, signal) => {
      if (liveGuideCatalogReader === undefined) {
        return Promise.resolve({ ok: false as const, reason: 'unavailable' })
      }
      return liveGuideCatalogReader(sessionId, signal)
    },
  })

  registerWaveS4Ux(ctx, { hubStore, inlineCoachingStore })

  registerWaveW2Showcase(ctx, {
    hubStore,
    deliverablesFocusStore,
    composeIntentStore,
    toastSource: s1ToastSource,
    attentionObservable: switchableAttention,
    leadComposerDeliveryScope,
    // BUG-544：必须透传第二参 options，否则「培养此角色」的 cultivationRole 在装配层被静默丢弃。
    openHq: (section, options) => { s3.openHq(section, options) },
  })
  return Promise.resolve()
}

function makeLeadComposerBridge(
  scoped: {
    readonly sessions: { binding(id: SessionId): { readonly ctx: ClientContext } | undefined }
    readonly uiWorkspace: { openSession(id: SessionId): void }
  },
  returnToMainFn: () => void,
  leadOf: (id: SessionId) => SessionId,
  cancelKey: object,
) {
  return {
    leadOf,
    cancelKey,
    openLead: (leadId: SessionId) => {
      returnToMainFn()
      scoped.uiWorkspace.openSession(leadId)
    },
    composerFor: (leadId: SessionId) => {
      const binding = scoped.sessions.binding(leadId)
      const inputApi = binding?.ctx.get('conversation')?.input
      return binding === undefined || inputApi === undefined ? undefined : inputApi.for(binding.ctx)
    },
  }
}

function registerWaveW2Showcase(
  ctx: ClientContext,
  deps: {
    readonly hubStore: HubSubViewStore
    readonly deliverablesFocusStore: DeliverablesFocusStore
    readonly composeIntentStore: ComposeIntentStore
    readonly toastSource: CompanyToastSource
    readonly attentionObservable: ReturnType<typeof createSwitchableAttentionObservable>
    readonly leadComposerDeliveryScope: object
    readonly openHq: (
      section?: 'overview' | 'ledger' | 'strategy' | 'cultivation',
      options?: { readonly cultivationRole?: RoleId },
    ) => void
  },
): void {
  const returnToMain = trackReturnToMain(ctx)

  ctx.inject(['sidebarRight'], (scoped) => {
    registerCompanyUserText(scoped, {
      openRole: (roleId, sessionId) => {
        void openOnSessionSurface(scoped.sidebarRight, returnToMain, () => {
          scoped.sidebarRight.openResource(companyRoleAddress(roleId, sessionId))
        })
      },
      openReq: (_sessionId, refId) => {
        deps.deliverablesFocusStore.publish(refId)
        void openOnSessionSurface(scoped.sidebarRight, returnToMain, () => {
          deps.hubStore.select('archive', 'deliverables')
          scoped.sidebarRight.openTab('company-archive')
        })
      },
    })
  })

  ctx.inject(['sessions', 'uiWorkspace', 'remote.session', 'remote.workspaceFiles', 'remote.commands', 'sidebarRight'], (scoped) => {
    const { leadOf, readWorkspaceText } = createCompanyDataPlane(scoped)
    const readLedger = readWorkspaceText(WORKSPACE_TEXT_PATHS.ledger, LEDGER_READ_LIMIT)
    const readCatalog = readWorkspaceText(WORKSPACE_TEXT_PATHS.catalog, CATALOG_READ_LIMIT)

    const requestRevision = (sessionId: SessionId, prompt: string): void => {
      prefillPromptToMain({
        sessionId,
        prompt,
        ...makeLeadComposerBridge(scoped, returnToMain, leadOf, deps.leadComposerDeliveryScope),
      })
    }

    registerCompanyResources(scoped, {
      readCatalog,
      readLedger,
      ...makeMotionResourceReaders(scoped.remote.workspaceFiles, leadOf),
      runCheck: makeMotionCheckRunner(scoped.remote.commands, leadOf),
      requestRevision,
      currentSessionId: () => {
        const snapshot = scoped.sessions.list.getSnapshot() as {
          readonly byId: Readonly<Record<string, TargetSessionRowLike | undefined>>
          readonly projectionsBySession?: Readonly<Record<string, { readonly values?: Readonly<Record<string, unknown>> } | undefined>>
        }
        const wsSnapshot = workspacesListOf(ctx)?.getSnapshot?.()
        return pickCompanySessionTarget(snapshot, wsSnapshot)?.id as SessionId | undefined
      },
      openFinal: (sessionId, path) => {
        void openOnSessionSurface(scoped.sidebarRight, returnToMain, () => {
          scoped.sidebarRight.openResource(sessionFileAddress(sessionId, path))
        })
      },
      openCultivation: (context) => {
        const activeCompany = hasActiveCompanySession(
          scoped.sessions.list.getSnapshot(),
          archivedSessionIdsFromContext(ctx),
        )
        if (!activeCompany) {
          deps.composeIntentStore.clear()
          deps.openHq('cultivation', context?.roleId === undefined ? undefined : { cultivationRole: context.roleId })
          deps.toastSource.notify(ctx.locale.bind(COMPANY_NS)('toast.cultivationNeedSession'))
          return
        }
        if (context?.filePath !== undefined && context.filePath.trim() !== '') {
          deps.composeIntentStore.publish({ filePath: context.filePath, target: 'hq' })
        }
        deps.openHq('cultivation', context?.roleId === undefined ? undefined : { cultivationRole: context.roleId })
      },
      startRoleSession: (roleId, sessionId) => {
        // BUG-595/622：对齐 HQ 的 BUG-565/566 守卫——按 scopedSessionId 及其所属根会话反查目标工作区，零工作区时先提醒且不清空主视图。
        const wsList = workspacesListOf(ctx)
        const wsSnapshot = typeof wsList?.getSnapshot === 'function'
          ? wsList.getSnapshot() as {
            readonly items?: readonly { readonly workspaceId?: string; readonly sessionIds?: readonly string[] }[]
          } | undefined
          : undefined
        const listSnap = scoped.sessions.list.getSnapshot()
        const rootSessionId = sessionId === undefined
          ? undefined
          : resolveRootSessionId(listSnap.byId, sessionId, listSnap.projectionsBySession)
        const workspaceId = sessionId === undefined
          ? undefined
          : wsSnapshot?.items?.find(item => Array.isArray(item.sessionIds) && (
            item.sessionIds.includes(sessionId)
            || (rootSessionId !== undefined && item.sessionIds.includes(rootSessionId))
          ))?.workspaceId
        const safeWorkspaceId = safeCompanyWorkspaceId(wsSnapshot?.items, workspaceId)
        if (safeWorkspaceId === undefined) {
          deps.toastSource.notify(ctx.locale.bind(COMPANY_NS)('toast.roleSessionNeedWorkspace'))
          return
        }
        returnToMain()
        scoped.uiWorkspace.startSession(
          safeWorkspaceId as Parameters<typeof scoped.uiWorkspace.startSession>[0],
          { agentPreset: roleId },
        )
      },
    })

    registerSessionChrome(scoped, {
      attentionObservable: deps.attentionObservable,
      openHqOverview: (sessionId) => {
        scoped.uiWorkspace.openSession(sessionId)
        deps.openHq('overview')
      },
    })
  })
}

function registerCompanyTabsWiring(
  ctx: ClientContext,
  attention: ReturnType<typeof createAttentionRegistry>,
  hubStore: HubSubViewStore,
  startupStore: StartupStore,
  deliverablesFocusStore: DeliverablesFocusStore,
  openHqStrategy: () => void,
  leadComposerDeliveryScope: object,
  sharePageHistory: SessionPageCoalescer['wrap'],
  sharedHistory: ObservableSnapshot<SharedHistorySnapshot>,
): void {
  ctx.inject(['sessions', 'uiWorkspace', 'remote.session', 'remote.workspaceFiles', 'remote.commands', 'slots', 'sidebarRight', 'sidebarRightTabs'], (scoped) => {
    const sessions = scoped.sessions
    const { leadOf, follow, readWorkspaceText } = createCompanyDataPlane(scoped)
    const floatTab = (tabId: TabId, rect?: FloatRectLike): void => { scoped.sidebarRight.float(tabId, rect) }
    const unfloatTab = (paneId: string): void => { scoped.sidebarRight.dock(paneId as PaneId) }
    const returnToMainFn = trackReturnToMain(scoped)
    const openMember = makeOpenMember({ sessions, uiWorkspace: scoped.uiWorkspace, leadOf, returnToMain: returnToMainFn })
    const openMemberAside = (
      sessionId: SessionId,
      memberId: string,
      target?: { readonly parentId?: string | null; readonly mode?: string | null },
    ): void => {
      if (target?.mode === 'external') return
      const parentId = target?.parentId !== undefined && target.parentId !== null
        ? target.parentId as SessionId
        : leadOf(sessionId)
      let resolvedMode: string | null | undefined = target?.mode
      if (resolvedMode !== 'one-shot' && resolvedMode !== 'unknown' && resolvedMode !== 'continuable') {
        const listSnap = sessions.list.getSnapshot() as {
          readonly projectionsBySession?: Readonly<Record<string, { readonly values?: { readonly subagentCatalog?: unknown } } | undefined>>
          readonly byId?: Readonly<Record<string, { readonly projectionValues?: { readonly subagentCatalog?: unknown } } | undefined>>
        }
        const parentLiveCat = listSnap.projectionsBySession?.[parentId]?.values?.subagentCatalog
        const parentColdCat = listSnap.byId?.[parentId]?.projectionValues?.subagentCatalog
        const catalog = isUnknownArray(parentLiveCat)
          ? parentLiveCat
          : isUnknownArray(parentColdCat)
            ? parentColdCat
            : undefined
        const catHit = catalog?.find(
          entry => typeof entry === 'object' && entry !== null && Reflect.get(entry, 'id') === memberId,
        )
        const catMode: unknown = catHit !== undefined && typeof catHit === 'object' && catHit !== null
          ? Reflect.get(catHit, 'mode')
          : undefined
        if (typeof catMode === 'string') resolvedMode = catMode
      }
      if (resolvedMode === 'external') return
      const mode = resolvedMode === 'one-shot' || resolvedMode === 'unknown' || resolvedMode === 'continuable'
        ? resolvedMode
        : 'unknown'
      openSubagentAside(
        scoped.sidebarRight,
        parentId,
        memberId as SessionId,
        { selectPanel: returnToMainFn },
        undefined,
        mode,
      )
    }
    const readLedger = readWorkspaceText(WORKSPACE_TEXT_PATHS.ledger, LEDGER_READ_LIMIT)
    const readCatalog = readWorkspaceText(WORKSPACE_TEXT_PATHS.catalog, CATALOG_READ_LIMIT)
    const tabsComposerBridge = makeLeadComposerBridge(scoped, returnToMainFn, leadOf, leadComposerDeliveryScope)
    const relayToMain = (sessionId: SessionId, roleId: RoleId): void => {
      relayMentionToMain({
        sessionId,
        roleId,
        ...tabsComposerBridge,
      })
    }
    const prefillMainComposer = (sessionId: SessionId, prompt: string): void => {
      prefillPromptToMain({
        sessionId,
        prompt,
        ...tabsComposerBridge,
      })
    }
    const listDrafts = (sessionId: SessionId, signal: AbortSignal) =>
      listRecentMotionDraftsBounded(scoped.remote.workspaceFiles, leadOf, sessionId, signal)
    const { readFilePreview: readDraftText } = makeMotionResourceReaders(scoped.remote.workspaceFiles, leadOf)
    const openDraft = (sessionId: SessionId, path: string): void => {
      void openOnSessionSurface(scoped.sidebarRight, returnToMainFn, () => {
        scoped.sidebarRight.openResource(sessionFileAddress(sessionId, path))
      })
    }

    // 启动策略：读走 workspaceFiles，点击直接定位至总部 HQ 的策略配置区（唯一主入口）。
    const { loadStartup } = createStartupHandlers({
      remote: scoped.remote,
      leadOf,
      readWorkspaceText,
      startupStore,
    })

    registerCompanyTabs(scoped, {
      attention,
      pageHistory: sharePageHistory(scoped.remote.session.page),
      sharedHistory,
      leadOf,
      follow,
      floatTab,
      unfloatTab,
      openMember,
      openMemberAside,
      relayToMain,
      prefillMainComposer,
      listDrafts,
      readDraftText,
      openDraft,
      readLedger,
      readCatalog,
      t: ctx.locale.bind(COMPANY_NS),
      hubStore,
      deliverablesFocusStore,
      returnToMain: returnToMainFn,
      openSplit: (preset: 'ops' | 'review' | 'quiet') => { openSplitPreset(scoped.sidebarRight, hubStore, preset) },
    })

    // BUG-636 / BUG-679：接管 `subagentchat` 页签标题的回退（座位内用 `useSessions` 响应式订阅，
    // 单层 `registerCompanySlot` 注册，右栏折叠重声明不再叠加重注）。
    registerSubagentChatTitle(scoped)

    // composer 入口：排在 auto-continue（未设 order = 0）之后；只显示状态，点击打开 HQ 策略区。
    registerCompanySlot(
      scoped.slots as CompanySlotRegistryLike,
      {
        name: 'conversation.input.left',
        id: 'company-strategy',
        order: 10,
        inject: (sessionId: SessionId) => ({
          sessionId,
          store: startupStore,
          load: loadStartup,
          open: openHqStrategy,
        }),
      },
      StrategyButton,
    )

    // BUG-290：会话还没开始时把「命令要等会话开始」说在明处（注册体住组件模块，可单测）。
    registerCommandScopeHint({ slots: scoped.slots as CompanySlotRegistryLike }, scoped.sessions.list)
  })
}

const DEV_TITLE_PREFIX_RE = /^(\[dev:[^\]]+\])\s*/u

function stripDevTitlePrefix(title: string): string {
  return title.replace(DEV_TITLE_PREFIX_RE, '')
}

function formatWithDevTitlePrefix(currentTitle: string, bareTitle: string): string {
  const m = DEV_TITLE_PREFIX_RE.exec(currentTitle)
  if (m === null) return bareTitle
  const prefix = m[1] ?? ''
  return bareTitle === '' ? prefix : `${prefix} ${bareTitle}`
}

function registerTitle(ctx: ClientContext): void {
  // 角色身份 UX · C 段：窗口标题带角色 + 整窗角色色条（2026-09-26 立，提案 §五 C）。
  // vendor 的 DocumentTitle 只在 activePanelId===null 时显示会话标题（用户真实用法下不可靠，
  // 实测"压根儿找不到变化"）⇒ 本效果无条件接管标题：始终「【角色】会话标题」；
  // 并把当前角色写到 :root[data-wk-role] 供 CSS 顶部色条使用。
  // 数据 = 上游 agentPreset 投影（A 段已验）+ 会话列表标题；订阅快照，无轮询。
  ctx.inject(['sessions'], (scoped) => {
    const tCompany = ctx.locale.bind(COMPANY_NS)
    let triggerUpdate: (() => void) | undefined
    scoped.effect(() => {
      const list = scoped.sessions.list
      const baseTitle = stripDevTitlePrefix(typeof document !== 'undefined' ? document.title : '')
      const tracker = applyTitleSnapshot(baseTitle)
      let desiredTitle: string | undefined
      let reapplying = false
      const writeTitle = (next: string): void => {
        if (typeof document === 'undefined') return
        const target = formatWithDevTitlePrefix(document.title, next)
        if (document.title === target) return
        reapplying = true
        try {
          document.title = target
        } finally {
          reapplying = false
        }
      }
      const update = (): void => {
        const state = list.getSnapshot()
        const current = mainViewSession(state.byId)
        const preset = current === undefined ? null : readPresetOf(list, current.id)
        const rawUpdate = titleUpdateFor({ current, preset, roleShort: ROLE_SHORT, titleOf: sessionTitleOf, t: tCompany })
        const result = tracker.apply(rawUpdate)
        desiredTitle = rawUpdate.title !== undefined ? result.title : undefined
        if (result.title !== undefined) writeTitle(result.title)
        const root = document.documentElement
        if (result.role === undefined) delete root.dataset.wkRole
        else root.dataset.wkRole = result.role
        // 按单个会话面板同步 data-company-role，避免全局 :root[data-wk-role] 污染分屏 standard 会话（BUG-587）。
        for (const el of conversationPanes(document)) {
          const sid = el.getAttribute(UPSTREAM_DOM_ANCHORS.conversationSession)
          if (sid !== null && sid !== '') {
            syncConversationPaneRole(sid, readPresetOf(list, sid as SessionId), document)
          }
        }
        const workshopIds: string[] = [...readStoredWorkshopSessionIds()]
        for (const [id, entry] of Object.entries(state.byId) as ReadonlyArray<
          [string, { readonly title?: string; readonly displayTitle?: string } | undefined]
        >) {
          if (entry !== undefined && (isWorkshopSessionTitle(entry.title) || isWorkshopSessionTitle(entry.displayTitle))) {
            workshopIds.push(id)
          }
        }
        syncHiddenWorkshopSidebarRows(workshopIds, 'title')
      }
      triggerUpdate = update
      update()
      const hasHead = (doc: { readonly head?: unknown }): boolean => doc.head !== null && doc.head !== undefined
      const observer = typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && hasHead(document)
        ? new MutationObserver(() => {
          if (!reapplying && desiredTitle !== undefined && stripDevTitlePrefix(document.title) !== desiredTitle) {
            writeTitle(desiredTitle)
          }
        })
        : null
      observer?.observe(document.head, { childList: true, characterData: true, subtree: true })
      const offList = list.subscribe(update)
      const offLocale = ctx.on('locale/change', update)
      return () => {
        triggerUpdate = undefined
        observer?.disconnect()
        observer?.takeRecords()
        offList()
        offLocale()
        desiredTitle = undefined
        const reset = tracker.apply({})
        if (reset.title !== undefined) writeTitle(reset.title)
        if (typeof document !== 'undefined') delete document.documentElement.dataset.wkRole
        clearConversationPaneRoles()
        clearHiddenWorkshopSidebarRows('title')
      }
    })
    scoped.inject(['layout'], (withLayout) => {
      withLayout.effect(() => {
        const off = withLayout.layout.panelInfo.subscribe(() => triggerUpdate?.())
        triggerUpdate?.()
        return off
      })
    })
  })
}

type TeamSessionSnapshotFace = RoleBadgeSourceFace & {
  readonly byId?: Readonly<Record<string, { readonly parentId?: string } | undefined>>
}

function resolveIsCompanySession(snapshot: TeamSessionSnapshotFace, sessionId: SessionId | undefined): boolean {
  if (sessionId === undefined) return true
  const visited = new Set<string>()
  let cur: string | undefined = sessionId
  while (cur !== undefined && cur !== '' && !visited.has(cur)) {
    visited.add(cur)
    if (isEmbeddedWorkshopSession(cur as SessionId)) return false
    const preset = readPresetFromSnapshot(snapshot, cur as SessionId)
    if (preset !== null) return isRoleId(preset)
    cur = snapshot.byId?.[cur]?.parentId
  }
  return false
}

function registerToolCards(ctx: ClientContext): void {
  // 委派工具卡（R3）+ 团队工具卡（S2）：把 CEO 的命名委托与团队动作渲染成公司语义的卡。
  // keyed slot 的 key 域是**开放**的（槽合同原话："a typo simply never renders"），
  // 所以 key 必须与 preset 里的 toolName / 官方工具名逐字一致——拼错不报错、只是永远不渲染。
  ctx.inject(['slots'], (scoped) => {
    let readSnapshot: (() => TeamSessionSnapshotFace) | undefined
    scoped.inject(['sessions'], (withSessions) => {
      withSessions.effect(() => {
        readSnapshot = () => withSessions.sessions.list.getSnapshot()
        return () => { readSnapshot = undefined }
      })
    })
    // rc.2 起**一键一 inject**（官方内置 toolview 全是这个形状：`readToolview`/`presentRow`…）。
    // 旧写法（一个 inject 回调里返回 disposer 数组）在 rc.2 下不再生效 ⇒ 委派卡/团队卡退化成通用行。
    // priority -1：keyed 槽 lowest renders——rc.2 的 vendor details-toolview 也在 spawn_teammate/
    // send_message/list_agents 等键上注册（priority 0），同键同优先级会 throw；我们 richer 的卡
    // 必须压过通用明细行 ⇒ 显式 -1（2026-09-25 UX 实验现场抓到，dag-probe 控制台红证）。
    for (const key of DELEGATION_TOOL_KEYS) {
      registerCompanySlot(
        scoped.slots as CompanySlotRegistryLike,
        { name: 'tool.call.toolview', key, priority: -1 },
        DelegationCard,
      )
    }
    for (const key of TEAM_TOOL_KEYS) {
      registerCompanySlot(
        scoped.slots as CompanySlotRegistryLike,
        {
          name: 'tool.call.toolview',
          key,
          priority: -1,
          inject: (sessionId?: SessionId) => ({
            isCompanySession: () => readSnapshot === undefined ? true : resolveIsCompanySession(readSnapshot(), sessionId),
          }),
        },
        TeamToolCard,
      )
    }
  })
}

function registerSidebarIdentity(ctx: ClientContext, identityStore: CompanyIdentityStore, viewerSeatsStore: ViewerSeatsStore): void {
  ctx.inject(['sessions', 'remote.workspaceFiles', 'slots'], (scoped) => {
    const slotRegistry = scoped.slots as CompanySlotRegistryLike
    registerCompanySlot(
      slotRegistry,
      { name: 'sidebar.brand.mark', priority: -1 },
      DreamTeamSidebarMark,
    )

    registerCompanySlot(
      slotRegistry,
      {
        name: UPSTREAM_CLIENT_SLOTS.sidebarBrandName,
        priority: -1,
        inject: () => ({ identityStore }),
      },
      DreamTeamBrandName,
    )

    registerCompanySlot(
      slotRegistry,
      {
        name: UPSTREAM_CLIENT_SLOTS.heroBrandMark,
        priority: -1,
        inject: () => ({ identityStore }),
      },
      DreamTeamHeroMark,
    )

    const sessions = scoped.sessions

    // 角色身份 UX · B 段：侧栏会话行首的角色徽标（官方 ambient 行装饰位，仅 idle 行渲染）。
    registerCompanySlot(
      slotRegistry,
      {
        name: 'sidebar.session.row.leading',
        id: 'company-role-badge',
        order: 0,
        inject: () => ({ roleSource: sessions.list }),
      },
      RoleBadge,
    )

    // 部署身份（2026-11-09）：订阅 sessions.list 等到可用会话后读一次 workspace 的 company.md，
    // 品牌从它取 productName；读不到（无会话/无文件/读失败）保持出厂词标——品牌是装饰面，不阻塞页面。
    const identityFiles = scoped.remote.workspaceFiles
    scoped.effect(() => {
      const list = scoped.sessions.list
      const leadOf = createLeadLookup(sessions)
      let disposed = false
      const isDisposed = (): boolean => disposed
      let activeController: AbortController | null = null
      let lastTargetKey: string | null = null

      let wsList = workspacesListOf(ctx)
      const pickTarget = (): { readonly id: SessionId; readonly cwd?: string } | undefined => {
        const snapshot = list.getSnapshot() as {
          readonly byId: Readonly<Record<string, (TargetSessionRowLike & { readonly id: SessionId }) | undefined>>
          readonly projectionsBySession?: Readonly<Record<string, { readonly values?: Readonly<Record<string, unknown>> } | undefined>>
        }
        const activeWsList = wsList ?? workspacesListOf(ctx)
        const wsSnap = typeof activeWsList?.getSnapshot === 'function' ? activeWsList.getSnapshot() : undefined
        return pickCompanySessionTarget(snapshot, wsSnap)
      }

      const syncIdentity = (): void => {
        if (disposed) return
        const target = pickTarget()
        if (target === undefined) {
          if (lastTargetKey !== null) {
            lastTargetKey = null
            activeController?.abort()
            activeController = null
            identityStore.reset()
            viewerSeatsStore.reset()
          }
          return
        }
        const leadId = leadOf(target.id)
        const targetKey = JSON.stringify([String(leadId), target.cwd ?? ''])
        if (targetKey === lastTargetKey) return
        lastTargetKey = targetKey
        // BUG-1105：切盘瞬间立即清空上一工作区品牌与远程席位快照，消除在途窗口跨盘路由串扰。
        identityStore.reset()
        viewerSeatsStore.reset()
        activeController?.abort()
        const controller = new AbortController()
        activeController = controller
        void (async () => {
          const isAborted = (sig: { readonly aborted: boolean }): boolean => sig.aborted
          const markFailed = (): void => {
            if (!isDisposed() && !isAborted(controller.signal) && lastTargetKey === targetKey) lastTargetKey = null
          }
          try {
            const result = await identityFiles.read(leadId, RUN_BUNDLE_PATHS.company, { limit: 200 }, controller.signal)
            if (!isDisposed() && !isAborted(controller.signal)) {
              const applied = identityStore.applyRead(result)
              if (!applied) markFailed()
            }
          } catch (error: unknown) {
            // intentional-fallback: 品牌读不到就用出厂词标；不把装饰面错误升级成页面错误。
            if (!isDisposed() && !isAborted(controller.signal)) {
              if (!errorText(error).includes('abort')) console.warn(`[company] identity read failed: ${errorText(error)}`)
              identityStore.reset()
              markFailed()
            }
          }
          try {
            const seats = await identityFiles.read(leadId, RUN_BUNDLE_PATHS.collaboration, { limit: 500 }, controller.signal)
            if (!isDisposed() && !isAborted(controller.signal)) {
              if (seats.ok && seats.value.eof) viewerSeatsStore.applyText(seats.value.text)
              else { viewerSeatsStore.applyText(undefined); markFailed() }
            }
          } catch (error: unknown) {
            // intentional-fallback: seat snapshot read failures leave the legacy single-host view; host routing stays fail-closed.
            if (!isDisposed() && !isAborted(controller.signal)) {
              if (!errorText(error).includes('abort')) console.warn(`[company] viewer seats read failed: ${errorText(error)}`)
              viewerSeatsStore.applyText(undefined)
              markFailed()
            }
          }
        })()
      }

      syncIdentity()
      const offList = list.subscribe(syncIdentity)
      const offWorkspaces = wsList?.subscribe?.(syncIdentity)
      const offReset = scoped.on('connection/reset', syncIdentity)
      const retryOnWindowEvent = (): void => { syncIdentity() }
      window.addEventListener('focus', retryOnWindowEvent)
      window.addEventListener(CULTIVATION_CHANGED_EVENT, retryOnWindowEvent)
      // BUG-828：workspaces 服务晚于 registerSidebarIdentity 就绪时重新挂载订阅与同步（支持早退销毁与 HMR 重注入）。
      const offLateWorkspaces = offWorkspaces === undefined
        ? attachLateWorkspacesSubscription(
          scoped,
          workspacesListOf,
          (nextList) => { wsList = nextList },
          syncIdentity,
          isDisposed,
        )
        : undefined
      return () => {
        disposed = true
        activeController?.abort()
        offList()
        offWorkspaces?.()
        offLateWorkspaces?.()
        offReset()
        window.removeEventListener('focus', retryOnWindowEvent)
        window.removeEventListener(CULTIVATION_CHANGED_EVENT, retryOnWindowEvent)
        identityStore.reset()
        viewerSeatsStore.reset()
      }
    })
  })
}
