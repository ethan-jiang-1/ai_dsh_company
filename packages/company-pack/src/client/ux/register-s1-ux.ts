/**
 * Wave S1 + W1 增量扩展槽装配：
 * - `shell.overlay` 全局 Toast
 * - `tool.call.toolview` (`request_signoff`) + `conversation.composer` 双签审批条
 * - `conversation.session.header.utilities` 顶栏待办角标（仅 pending > 0 出现）
 * - `conversation.hero.options` 紧凑单钮「动议模板」菜单
 * - `conversation.input.left` 活跃会话「检核命令」紧凑菜单（替代空白态矛盾的常驻 40px 指挥带）
 * - `conversation.composer.dock` 极简角色状态胶囊
 * - `conversation.chat.commandview` + `conversation.chat.assistant-actions` + `sidebar.right.tab.document.actions`
 * （W1 已撤掉无图标的 `sidebar.footer.action` 漂浮项）
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { AttentionItem, LivePending } from '../../lib/presence/attention.ts'
import { COMPANY_NS } from '../locales.ts'
import type { HubSubViewStore } from '../tabs/hub-subview-store.ts'
import type { AttentionRegistry } from '../wiring/attention-registry.ts'
import { openOnSessionSurface, trackReturnToMain } from '../wiring/sidebar-right-guard.ts'
import type { ComposeIntentStore } from '../cultivation/compose-intent-store.ts'
import type { DeliverablesFocusStore } from '../tabs/deliverables-focus-store.ts'
import {
  ComposerStatusPill,
  HeaderAttentionUtility,
  HeroMotionOptions,
  MotionCommandDock,
} from './ambient-chrome.tsx'
import { COMPANY_COMMAND_VIEW_KEYS, CompanyCommandView } from './command-views.tsx'
import { createCompanyToastSource, CompanyToastOverlay } from './company-toast.tsx'
import { AssistantCultivateAction, DeliverableFinalDocActions } from './contextual-actions.tsx'
import {
  isSignoffPendingInteraction,
  SIGNOFF_TOOL_KEY,
  SignoffComposerCard,
  SignoffToolView,
  type SignoffDisplayReason,
} from './signoff-card.tsx'

import type { HqSection } from './company-hq.tsx'

export const S1_CLIENT_SURFACE_IDS = {
  toastOverlay: 'company-toast',
  headerAttention: 'company-attention',
  heroMotions: 'company-hero-motions',
  motionDock: 'company-motion-dock',
  composerDock: 'company-status-pill',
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
  readonly openHq?: (section?: HqSection) => void
  readonly composeIntentStore?: ComposeIntentStore | undefined
  readonly deliverablesFocusStore?: DeliverablesFocusStore | undefined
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
  const toastSource = createCompanyToastSource()
  const attentionObservable = deps.attentionObservable ?? asAttentionObservable(deps.attention)

  ctx.inject(['slots'], (scoped) => {
    scoped.slots.inject('shell.overlay', () =>
      scoped.slots.register({
        name: 'shell.overlay',
        id: S1_CLIENT_SURFACE_IDS.toastOverlay,
        locale: COMPANY_NS,
        inject: () => ({
          hooks: { toastState: toastSource.store },
          dismiss: toastSource.dismiss,
        }),
      }, CompanyToastOverlay),
    )

    scoped.slots.inject('tool.call.toolview', () =>
      scoped.slots.register({
        name: 'tool.call.toolview',
        key: SIGNOFF_TOOL_KEY,
        priority: -1,
        locale: COMPANY_NS,
      }, SignoffToolView),
    )
    scoped.slots.inject('conversation.composer', () =>
      scoped.slots.register({
        name: 'conversation.composer',
        priority: 0,
        locale: COMPANY_NS,
        select: ({ pendingInteraction }) => (
          isSignoffPendingInteraction(pendingInteraction) ? pendingInteraction : null
        ),
        inject: () => ({
          resolveReason: typeof ctx.locale?.resolveText === 'function'
            ? (reason: SignoffDisplayReason) => ctx.locale.resolveText(reason)
            : undefined,
        }),
      }, SignoffComposerCard),
    )
  })

  const returnToMain = trackReturnToMain(ctx)

  ctx.inject(['slots', 'sidebarRight', 'sessions'], (scoped) => {
    const safeOpenTab = (
      tabId: 'company-attention' | 'company-board' | 'company-deliverables',
      onSuccess?: () => void,
    ): void => {
      openOnSessionSurface(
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
      if (context?.messageId !== undefined && context.messageId.trim() !== '') {
        return context.messageId.trim()
      }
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

    const openCultivation = (context?: { readonly messageId?: string; readonly filePath?: string }): void => {
      deps.composeIntentStore?.publish({
        ...context,
        target: 'hq',
      })
      deps.openHq?.('cultivation')
      const ref = formatContextRef(context)
      toastSource.notify(
        ref === null ? t('toast.cultivationDraftReady') : t('toast.cultivationDraftContext', { ref }),
        'success',
      )
    }

    const openDeliverables = (filePath?: string): void => {
      if (filePath !== undefined) deps.deliverablesFocusStore?.publish(filePath)
      safeOpenTab('company-deliverables', () => {
        toastSource.notify(t('toast.reviewOpened'), 'success')
      })
    }

    scoped.slots.inject('conversation.session.header.utilities', () =>
      scoped.slots.register({
        name: 'conversation.session.header.utilities',
        id: S1_CLIENT_SURFACE_IDS.headerAttention,
        order: 20,
        locale: COMPANY_NS,
        inject: () => ({
          hooks: { attentionItems: attentionObservable },
          openTab: (tabId: 'company-attention' | 'company-board') => { safeOpenTab(tabId) },
        }),
      }, HeaderAttentionUtility),
    )

    scoped.slots.inject('conversation.hero.options', () =>
      scoped.slots.register({
        name: 'conversation.hero.options',
        id: S1_CLIENT_SURFACE_IDS.heroMotions,
        order: 20,
        locale: COMPANY_NS,
        inject: () => ({
          notifyDraft: (label: string) => {
            toastSource.notify(t('toast.templateApplied', { label }), 'success')
          },
        }),
      }, HeroMotionOptions),
    )

    scoped.slots.inject('conversation.input.left', () =>
      scoped.slots.register({
        name: 'conversation.input.left',
        id: S1_CLIENT_SURFACE_IDS.motionDock,
        order: 12,
        locale: COMPANY_NS,
        inject: (sessionId: SessionId) => ({
          hooks: { attentionItems: attentionObservable },
          openTab: (tabId: 'company-attention' | 'company-board') => { safeOpenTab(tabId) },
          onDraftCommand: (cmd: string) => {
            const binding = scoped.sessions.binding(sessionId)
            if (binding !== undefined) {
              toastSource.notify(t('toast.commandSent', { cmd: cmd.trim() }), 'success')
            }
          },
        }),
      }, MotionCommandDock),
    )

    scoped.slots.inject('conversation.composer.dock', () =>
      scoped.slots.register({
        name: 'conversation.composer.dock',
        id: S1_CLIENT_SURFACE_IDS.composerDock,
        order: 20,
        locale: COMPANY_NS,
        inject: () => ({
          hooks: { attentionItems: attentionObservable },
          openTab: (tabId: 'company-attention' | 'company-board') => { safeOpenTab(tabId) },
        }),
      }, ComposerStatusPill),
    )

    for (const cmdKey of COMPANY_COMMAND_VIEW_KEYS) {
      scoped.slots.inject('conversation.chat.commandview', () =>
        scoped.slots.register({
          name: 'conversation.chat.commandview',
          key: cmdKey,
          locale: COMPANY_NS,
          inject: () => ({ openDeliverables: () => { openDeliverables() } }),
        }, CompanyCommandView),
      )
    }

    scoped.slots.inject('conversation.chat.assistant-actions', () =>
      scoped.slots.register({
        name: 'conversation.chat.assistant-actions',
        id: S1_CLIENT_SURFACE_IDS.assistantCultivate,
        order: 20,
        locale: COMPANY_NS,
        inject: () => ({ openCultivation }),
      }, AssistantCultivateAction),
    )

    scoped.slots.inject('sidebar.right.tab.document.actions', () =>
      scoped.slots.register({
        name: 'sidebar.right.tab.document.actions',
        id: S1_CLIENT_SURFACE_IDS.docFinalActions,
        order: 20,
        locale: COMPANY_NS,
        inject: () => ({ openDeliverables, openCultivation }),
      }, DeliverableFinalDocActions),
    )
  })
}
