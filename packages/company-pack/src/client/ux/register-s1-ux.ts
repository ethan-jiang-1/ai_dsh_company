/**
 * Wave S1 + W1 增量扩展槽装配（管理者减重收口）：
 * - `shell.overlay` 全局 Toast
 * - `tool.call.toolview` (`request_signoff`) + `conversation.composer` 拍板审批条
 * - `conversation.session.header.utilities` 顶栏待办角标（仅 pending > 0 出现）
 * - `conversation.input.left` 正式推进态「交付前检查」紧凑菜单（空白与普通对话静默隐身）
 * - `conversation.chat.commandview` + `conversation.chat.assistant-actions` + `sidebar.right.tab.document.actions`
 * （Hero `conversation.hero.options` 已卸载归还 DSH 原生白纸；`sidebar.footer.action` 已在 W1 撤掉；`conversation.composer.dock` 重复胶囊已在 V6.5 Slice 1 撤掉）
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createLeadLookup } from '../contract/company-session-adapters.ts'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { isRoleId, type RoleId } from '../../lib/shared/role-copy.ts'
import { parentSessionIdOf } from '../../lib/shared/session-lineage.ts'
import type { AttentionItem, LivePending } from '../../lib/presence/attention.ts'
import { COMPANY_NS } from '../locales.ts'
import type { HubSubViewStore } from '../contract/hub-subview-store.ts'
import type { AttentionRegistry } from '../contract/attention-registry.ts'
import { openOnSessionSurface, trackReturnToMain } from '../contract/sidebar-right-guard.ts'
import { registerCompanySlot, type CompanySlotRegistryLike } from '../contract/company-slot-register.ts'
import type { ComposeIntentStore } from '../contract/compose-intent-store.ts'
import { extractDeliverableTarget, type DeliverablesFocusStore } from '../contract/deliverables-focus-store.ts'
import type { MotionCheckIntentStore } from '../contract/motion-check-intent-store.ts'
import { companyMotionAddress, normalizeSafeSegment } from '../contract/resource-addresses.ts'
import {
  HeaderAttentionUtility,
  MotionCommandDock,
} from './ambient-chrome.tsx'
import {
  BOARD_DECISION_COMPOSER_ID,
  BoardDecisionCard,
  matchBoardDecisionPending,
} from './board-decision-card.tsx'
import { COMPANY_COMMAND_VIEW_KEYS, CompanyCommandView } from './command-views.tsx'
import { createCompanyToastSource, CompanyToastOverlay, type CompanyToastSource } from './company-toast.tsx'
import {
  INLINE_COACHING_OVERLAY_ID,
  InlineCoachingOverlay,
  type InlineCoachingStore,
  type InlineCoachingWorkshopDraft,
} from './inline-coaching-overlay.tsx'
import { makeCultivationActions } from '../contract/cultivation-actions.ts'
import { AssistantCultivateAction, DeliverableFinalDocActions } from './contextual-actions.tsx'
import type { ViewerSeatsStore } from '../contract/viewer-seats.ts'
import { createRightSidebarExpandedObservable, HuddleRibbon } from './huddle-ribbon.tsx'
import {
  isSignoffPendingInteraction,
  SIGNOFF_TOOL_KEY,
  SignoffComposerCard,
  SignoffToolView,
  type SignoffDisplayReason,
} from './signoff-card.tsx'

import type { HqSection } from './company-hq.tsx'
import {
  archivedSessionIdsFromContext,
  hasActiveCompanySession,
  pickCompanySessionTarget,
  readCompanyPulse,
  readSessionProjectionValues,
  type ProjectionBag,
  type TargetSessionRowLike,
} from '../contract/workspace-text.ts'
import { readPresetOf } from '../contract/RoleBadge.tsx'

export const S1_CLIENT_SURFACE_IDS = {
  toastOverlay: 'company-toast',
  inlineCoachingOverlay: INLINE_COACHING_OVERLAY_ID,
  boardDecision: BOARD_DECISION_COMPOSER_ID,
  headerAttention: 'company-attention',
  motionDock: 'company-motion-dock',
  composerDock: 'company-status-pill',
  huddleRibbon: 'company-huddle-ribbon',
  assistantCultivate: 'company-cultivate',
  docFinalActions: 'company-final-actions',
} as const

export const S1_TOOL_KEYS = {
  signoff: SIGNOFF_TOOL_KEY,
  commands: COMPANY_COMMAND_VIEW_KEYS,
} as const

export interface WaveS1Deps {
  readonly attention: AttentionRegistry
  readonly attentionObservable?: ObservableSnapshot<readonly Pick<AttentionItem, 'kind'>[]> | undefined
  readonly hubStore?: HubSubViewStore
  readonly openHq?: (section?: HqSection, options?: { readonly cultivationRole?: RoleId }) => void
  readonly composeIntentStore?: ComposeIntentStore | undefined
  readonly deliverablesFocusStore?: DeliverablesFocusStore | undefined
  readonly motionCheckIntentStore?: MotionCheckIntentStore | undefined
  readonly inlineCoachingStore?: InlineCoachingStore | undefined
  readonly viewerSeatsStore?: ViewerSeatsStore | undefined
  readonly toastSource?: CompanyToastSource | undefined
}

/** 将 AttentionRegistry 包装为纯 ObservableSnapshot 供各槽 `hooks` 隔层消费。 */
export function asAttentionObservable(attention: AttentionRegistry): ObservableSnapshot<readonly LivePending[]> {
  return {
    getSnapshot: () => attention.snapshot(),
    subscribe: listener => attention.subscribe(listener),
  }
}

/** 挂载原生增量体验槽贡献。 */
export function registerWaveS1Ux(ctx: ClientContext, deps: WaveS1Deps): void {
  const t = ctx.locale.bind(COMPANY_NS)
  const toastSource = deps.toastSource ?? createCompanyToastSource()
  const attentionObservable = deps.attentionObservable ?? asAttentionObservable(deps.attention)

  let liveSessions: ClientContext['sessions'] | undefined

  ctx.inject(['sessions'], (scopedSessions) => {
    const bound = scopedSessions.sessions
    liveSessions = bound
    scopedSessions.effect(() => () => {
      if (liveSessions === bound) liveSessions = undefined
    })
  })

  ctx.inject(['slots'], (scoped) => {
    const slotRegistry = scoped.slots as CompanySlotRegistryLike
    registerCompanySlot(
      slotRegistry,
      {
        name: 'shell.overlay',
        id: S1_CLIENT_SURFACE_IDS.toastOverlay,
        inject: () => ({
          hooks: { toastState: toastSource.store },
          dismiss: toastSource.dismiss,
        }),
      },
      CompanyToastOverlay,
    )

    registerCompanySlot(
      slotRegistry,
      {
        name: 'tool.call.toolview',
        key: SIGNOFF_TOOL_KEY,
        priority: -1,
      },
      SignoffToolView,
    )

    // V6.5 Slice 3 闸门 A：priority -1 严判公司董事会分歧问询；普通提问与 plan-review 返回 null 透传上游。
    registerCompanySlot(
      slotRegistry,
      {
        name: 'conversation.composer',
        id: S1_CLIENT_SURFACE_IDS.boardDecision,
        priority: -1,
        select: (owner: { readonly pendingInteraction?: unknown }) => matchBoardDecisionPending(owner.pendingInteraction),
      },
      BoardDecisionCard,
    )

    const pendingFocusTimers = new Set<ReturnType<typeof setTimeout>>()
    scoped.effect(() => () => {
      for (const timer of pendingFocusTimers) clearTimeout(timer)
      pendingFocusTimers.clear()
    })

    registerCompanySlot(
      slotRegistry,
      {
        name: 'conversation.composer',
        priority: 0,
        select: ({ pendingInteraction }: { readonly pendingInteraction?: unknown }) => (
          isSignoffPendingInteraction(pendingInteraction) ? pendingInteraction : null
        ),
        inject: (sessionId: SessionId) => {
          const locale = (ctx as { readonly locale?: { readonly resolveText?: (text: SignoffDisplayReason) => string } }).locale
          const resolveText = locale?.resolveText
          return {
            resolveReason: typeof resolveText === 'function'
              ? (reason: SignoffDisplayReason) => resolveText.call(locale, reason)
              : undefined,
            prefillAfterReject: (prefillText: string) => {
              const binding = liveSessions?.binding(sessionId)
              const inputApi = binding?.ctx.get('conversation')?.input
              if (binding == null || inputApi == null) return
              const control = inputApi.for(binding.ctx)
              const current = control.state.getSnapshot().draft.trim()
              control.setDraft(current === '' ? prefillText : `${prefillText}${current}`)
              control.focus()
              // 审批卡卸载恢复主输入框后补一拍焦点；卸载或会话切换时清理，防悬空聚焦。
              const timer = setTimeout(() => {
                pendingFocusTimers.delete(timer)
                if (liveSessions?.binding(sessionId) === binding) {
                  control.focus()
                }
              }, 0)
              pendingFocusTimers.add(timer)
            },
          }
        },
      },
      SignoffComposerCard,
    )
  })

  if (deps.inlineCoachingStore !== undefined) {
    const coachingStore = deps.inlineCoachingStore
    ctx.inject(['slots', 'remote.commands', 'sessions'], (cmdScoped) => {
      const currentLang = (): 'zh' | 'en' => (t('meta.language') === 'en' ? 'en' : 'zh')
      // BUG-691：子代理会话上的 commands.execute 会被 session/subagent-ownership 拒；命令归并到 Lead 根会话。
      const leadOf = createLeadLookup(cmdScoped.sessions)
      registerCompanySlot(
        cmdScoped.slots as CompanySlotRegistryLike,
        {
          name: 'shell.overlay',
          id: S1_CLIENT_SURFACE_IDS.inlineCoachingOverlay,
          inject: () => ({
            hooks: { coachingRequest: coachingStore.store },
            close: coachingStore.close,
            cultivationActions: (sessionId: SessionId) => makeCultivationActions(
              cmdScoped.remote.commands,
              leadOf(sessionId),
              { language: currentLang },
            ),
            leadOf,
            toastSource,
            viewerSeatsStore: deps.viewerSeatsStore,
            openWorkshop: deps.openHq === undefined
              ? undefined
              : (roleId: RoleId, draft?: InlineCoachingWorkshopDraft) => {
                deps.composeIntentStore?.publish({
                  roleId,
                  target: 'hq',
                  ...(draft?.sessionId === undefined ? {} : { sessionId: String(draft.sessionId) }),
                  ...(draft?.expectation === undefined ? {} : { expectation: draft.expectation }),
                  ...(draft?.body === undefined ? {} : { body: draft.body }),
                  ...(draft?.work === undefined ? {} : { work: draft.work }),
                  ...(draft?.sceneText === undefined ? {} : { sceneText: draft.sceneText }),
                  ...(draft?.filePath === undefined ? {} : { filePath: draft.filePath }),
                  ...(draft?.messageId === undefined ? {} : { messageId: draft.messageId }),
                })
                deps.openHq?.('cultivation', { cultivationRole: roleId })
              },
          }),
        },
        InlineCoachingOverlay,
      )
    })
  }

  const returnToMain = trackReturnToMain(ctx)

  ctx.inject(['slots', 'sidebarRight', 'sessions'], (scoped) => {
    const safeOpenTab = (
      tabId: 'company-attention' | 'company-board' | 'company-deliverables',
      onSuccess?: () => void,
    ): void => {
      void openOnSessionSurface(
        scoped.sidebarRight,
        returnToMain,
        () => {
          if (tabId === 'company-attention') {
            deps.hubStore?.select('ops', 'attention')
            scoped.sidebarRight.openTab('company-ops')
          } else if (tabId === 'company-board') {
            deps.hubStore?.select('ops', 'presence')
            scoped.sidebarRight.openTab('company-ops')
          } else {
            deps.hubStore?.select('archive', 'deliverables')
            scoped.sidebarRight.openTab('company-archive')
          }
        },
        (error) => {
          const message = error instanceof Error ? error.message : String(error)
          toastSource.notify(message)
        },
        onSuccess,
      )
    }

    const formatContextRef = (context?: { readonly messageId?: string; readonly filePath?: string }): string | null => {
      if (context?.filePath !== undefined && context.filePath.trim() !== '') {
        const parts = context.filePath.trim().split(/[\\/]/).filter(part => part !== '')
        const leaf = parts.at(-1)
        const parent = parts.at(-2)
        if (leaf !== undefined && leaf.toLowerCase() === 'final.md' && parent !== undefined) {
          return `${parent}/${leaf}`
        }
        return leaf ?? context.filePath.trim()
      }
      return null
    }

    let stopOutcome: (() => void) | null = null
    scoped.effect(() => () => {
      stopOutcome?.()
      stopOutcome = null
    })

    // BUG-554：空白会话不渲染消息时间线，Host 已执行的斜杠命令没有任何回执；
    // 订阅上游 command/executed，在空白公司会话里用全局 Toast 明示结果/错误。
    interface CommandExecutedResultLike { readonly kind?: string; readonly text?: string }
    const eventBus = scoped.events as {
      readonly on: (name: string, listener: (...args: readonly unknown[]) => void) => () => void
    }
    scoped.effect(() => eventBus.on('command/executed', (rawSessionId, rawName, rawResult) => {
      if (typeof rawSessionId !== 'string') return
      const sessionId = rawSessionId as SessionId
      const row = (scoped.sessions.list.getSnapshot().byId as Readonly<Record<string, { readonly blank?: boolean } | undefined>>)[sessionId]
      if (row?.blank !== true) return
      const preset = readPresetOf(scoped.sessions.list, sessionId)
      // 只有确定是非公司预设才不打扰；空白会话尚未落 preset 时仍要给回执（否则又是静默）。
      if (preset !== null && !isRoleId(preset)) return
      const result = (rawResult ?? {}) as CommandExecutedResultLike
      const command = typeof rawName === 'string' && rawName !== '' ? `/${rawName}` : '/'
      const detail = typeof result.text === 'string' && result.text.trim() !== '' ? result.text.trim() : t('toast.noOutput')
      toastSource.notify(t(result.kind === 'error' ? 'toast.blankCommandFailed' : 'toast.blankCommandDone', {
        cmd: command,
        text: detail,
      }))
    }))

    const openCultivation = (context?: {
      readonly sessionId?: string
      readonly parentSessionId?: string
      readonly mode?: 'continuable' | 'one-shot' | 'unknown'
      readonly roleId?: string
      readonly messageId?: string
      readonly filePath?: string
    }): void => {
      stopOutcome?.()
      stopOutcome = null
      const activeCompany = hasActiveCompanySession(
        scoped.sessions.list.getSnapshot(),
        archivedSessionIdsFromContext(ctx),
      )
      if (!activeCompany) {
        deps.composeIntentStore?.clear()
        deps.openHq?.('cultivation')
        toastSource.notify(t('toast.cultivationNeedSession'))
        return
      }
      const ref = formatContextRef(context)
      const intentStore = deps.composeIntentStore
      const activePreset = (() => {
        const snap = scoped.sessions.list.getSnapshot() as {
          readonly byId: Readonly<Record<string, TargetSessionRowLike | undefined>>
          readonly projectionsBySession?: Readonly<Record<string, { readonly values?: ProjectionBag } | undefined>>
        }
        const picked = pickCompanySessionTarget(snap, undefined)
        const preset = picked === undefined ? undefined : readSessionProjectionValues(snap, picked.id)?.agentPreset
        return typeof preset === 'string' && isRoleId(preset) ? preset : undefined
      })()
      const targetRole: RoleId = context?.roleId !== undefined && isRoleId(context.roleId)
        ? context.roleId
        : (activePreset ?? deps.viewerSeatsStore?.get().primarySeat ?? 'ceo')
      if (
        intentStore !== undefined
        && typeof intentStore.subscribeOutcome === 'function'
        && context?.messageId !== undefined
        && context.messageId.trim() !== ''
      ) {
        const expectedId = intentStore.peekNextId?.()
        const state = { settled: false }
        const unsub = intentStore.subscribeOutcome((outcome) => {
          if (expectedId !== undefined && outcome.id !== expectedId) return
          state.settled = true
          unsub()
          if (stopOutcome === unsub) stopOutcome = null
          if (outcome.ok) {
            toastSource.notify(
              ref === null ? t('toast.cultivationDraftReady') : t('toast.cultivationDraftContext', { ref }),
              'success',
            )
          } else {
            toastSource.notify(t('toast.cultivationDraftFailed', { problem: outcome.problem }))
          }
        })
        deps.composeIntentStore?.publish({
          ...context,
          roleId: targetRole,
          target: 'hq',
        })
        deps.openHq?.('cultivation', { cultivationRole: targetRole })
        if (!state.settled) {
          stopOutcome = unsub
        } else {
          unsub()
        }
        return
      }
      deps.composeIntentStore?.publish({
        ...context,
        roleId: targetRole,
        target: 'hq',
      })
      deps.openHq?.('cultivation', { cultivationRole: targetRole })
      toastSource.notify(
        ref === null ? t('toast.cultivationDraftReady') : t('toast.cultivationDraftContext', { ref }),
        'success',
      )
    }

    const leadOf = createLeadLookup(scoped.sessions)

    const openMotionResource = (targetSessionId: SessionId, safeSlug: string, successText: string): void => {
      void openOnSessionSurface(
        scoped.sidebarRight,
        returnToMain,
        () => {
          scoped.sidebarRight.openResource(companyMotionAddress(targetSessionId, safeSlug))
        },
        (error) => {
          toastSource.notify(error instanceof Error ? error.message : String(error))
        },
        () => {
          toastSource.notify(successText, 'success')
        },
      )
    }

    const openDeliverables = (filePath?: string, explicitSessionId?: SessionId): void => {
      const rawTarget = filePath === undefined ? null : extractDeliverableTarget(filePath)
      const safeSlug = rawTarget === null ? null : normalizeSafeSegment(rawTarget)
      if (safeSlug !== null) {
        const snap = scoped.sessions.list.getSnapshot() as {
          readonly byId: Readonly<Record<string, TargetSessionRowLike | undefined>>
          readonly projectionsBySession?: Readonly<Record<string, { readonly values?: ProjectionBag } | undefined>>
        }
        const candidateSession = explicitSessionId ?? (pickCompanySessionTarget(snap, undefined)?.id as SessionId | undefined)
        if (candidateSession !== undefined) {
          openMotionResource(leadOf(candidateSession), safeSlug, t('toast.reviewOpened'))
          return
        }
      }
      if (filePath !== undefined) deps.deliverablesFocusStore?.publish(filePath)
      safeOpenTab('company-deliverables', () => {
        toastSource.notify(t('toast.reviewOpened'), 'success')
      })
    }

    const slotRegistry = scoped.slots as CompanySlotRegistryLike
    registerCompanySlot(
      slotRegistry,
      {
        name: 'conversation.session.header.utilities',
        id: S1_CLIENT_SURFACE_IDS.headerAttention,
        order: 20,
        inject: () => ({
          hooks: { attentionItems: attentionObservable },
          openTab: (tabId: 'company-attention' | 'company-board' | 'company-deliverables') => { safeOpenTab(tabId) },
        }),
      },
      HeaderAttentionUtility,
    )

    const rightSidebarExpanded = createRightSidebarExpandedObservable(
      scoped.sidebarRight,
      typeof document === 'undefined' ? undefined : document,
    )
    scoped.effect(() => () => { rightSidebarExpanded.dispose() }, 'company-pack: rightbar expanded observer')

    registerCompanySlot(
      slotRegistry,
      {
        name: 'conversation.input.dock',
        id: S1_CLIENT_SURFACE_IDS.huddleRibbon,
        order: 15,
        inject: () => ({
          hooks: { rightSidebarExpanded: rightSidebarExpanded.observable },
          openLiveDesk: () => {
            safeOpenTab('company-board', () => { rightSidebarExpanded.sync() })
          },
        }),
      },
      HuddleRibbon,
    )

    registerCompanySlot(
      slotRegistry,
      {
        name: 'conversation.input.left',
        id: S1_CLIENT_SURFACE_IDS.motionDock,
        order: 12,
        inject: (sessionId: SessionId) => ({
          hooks: { attentionItems: attentionObservable },
          openTab: (tabId: 'company-attention' | 'company-board' | 'company-deliverables') => { safeOpenTab(tabId) },
          // BUG-550：把焦点还给本会话 composer；Menu 的 refocusAfterSelection 只在焦点落在 body/列表内时才抢回锚点。
          focusComposer: () => {
            const binding = scoped.sessions.binding(sessionId)
            binding?.ctx.get('conversation')?.input.for(binding.ctx).focus()
          },
          onRunPreDeliveryCheck: () => {
            const targetSessionId = leadOf(sessionId)
            const snap = scoped.sessions.list.getSnapshot()
            const pulse = readCompanyPulse(readSessionProjectionValues(snap, String(targetSessionId)))
            const rawSlug = pulse?.activeMotionSlug
            const safeSlug = rawSlug === undefined ? null : normalizeSafeSegment(rawSlug)
            if (safeSlug !== null) {
              deps.motionCheckIntentStore?.publish({ sessionId: targetSessionId, slug: safeSlug })
              openMotionResource(targetSessionId, safeSlug, t('toast.preDeliveryStarted', { slug: safeSlug }))
              return
            }
            safeOpenTab('company-deliverables', () => {
              toastSource.notify(t('toast.preDeliveryNoActiveMotion'))
            })
          },
        }),
      },
      MotionCommandDock,
    )

    for (const cmdKey of COMPANY_COMMAND_VIEW_KEYS) {
      registerCompanySlot(
        slotRegistry,
        {
          name: 'conversation.chat.commandview',
          key: cmdKey,
          inject: () => ({ openDeliverables: () => { openDeliverables() } }),
        },
        CompanyCommandView,
      )
    }

    const openAssistantCoaching = (context?: {
      readonly sessionId?: string
      readonly parentSessionId?: string
      readonly mode?: 'continuable' | 'one-shot' | 'unknown'
      readonly roleId?: string
      readonly messageId?: string
      readonly filePath?: string
    }): void => {
      if (deps.inlineCoachingStore !== undefined && typeof context?.sessionId === 'string' && context.sessionId !== '') {
        const entry = liveSessions?.list.getSnapshot().byId[context.sessionId as SessionId] as
          { readonly origin?: unknown; readonly parentId?: unknown; readonly parentSessionId?: unknown } | undefined
        const isSubagent = entry?.origin === 'subagent'
        const parentId = isSubagent
          ? (parentSessionIdOf(entry) ?? context.parentSessionId)
          : undefined
        const targetSession = (parentId ?? context.sessionId) as SessionId
        const defaultRole = typeof context.roleId === 'string' && isRoleId(context.roleId)
          ? context.roleId
          : (deps.viewerSeatsStore?.get().primarySeat ?? 'ceo')
        deps.inlineCoachingStore.open({
          sessionId: targetSession,
          defaultRole,
          ...(context.messageId === undefined ? {} : { messageId: context.messageId }),
          ...(context.filePath === undefined ? {} : { filePath: context.filePath }),
        })
        return
      }
      openCultivation(context)
    }

    registerCompanySlot(
      slotRegistry,
      {
        name: 'conversation.chat.assistant-actions',
        id: S1_CLIENT_SURFACE_IDS.assistantCultivate,
        order: 20,
        inject: () => ({ openCultivation: openAssistantCoaching }),
      },
      AssistantCultivateAction,
    )

    registerCompanySlot(
      slotRegistry,
      {
        name: 'sidebar.right.tab.document.actions',
        id: S1_CLIENT_SURFACE_IDS.docFinalActions,
        order: 20,
        inject: (sessionId: SessionId) => ({
          openDeliverables: (filePath?: string) => { openDeliverables(filePath, sessionId) },
          openCultivation,
        }),
      },
      DeliverableFinalDocActions,
    )
  })
}
