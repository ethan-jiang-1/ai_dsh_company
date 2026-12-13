/**
 * Wave S4 总装配：`ctx.uiConversation.events.register` + `conversation.chat.turnTail` 列表条目。
 * 严格避免占用 `'chat'` 对话分组 L3 禁区。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { COMPANY_NS } from '../locales.ts'
import { registerCompanySlot, type CompanySlotRegistryLike } from '../contract/company-slot-register.ts'
import type { HubSubViewStore } from '../contract/hub-subview-store.ts'
import { openOnSessionSurface, trackReturnToMain } from '../contract/sidebar-right-guard.ts'
import {
  COMPANY_TURN_TAIL_ID,
  CompanyTurnTailCard,
  companyTurnSummaryDefinition,
} from './company-turn-tail.tsx'
import {
  CULTIVATION_SELECTION_ID,
  CompanyQuoteSelectionAction,
  CultivationSelectionAction,
  QUOTE_SELECTION_KEY,
  QUOTE_SELECTION_PRIORITY,
} from './cultivation-selection-action.tsx'
import type { InlineCoachingStore } from './inline-coaching-overlay.tsx'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { resolveSessionDisplayRole } from '../../lib/delegation/delegation-tree.ts'
import { isEmbeddedWorkshopSession } from '../contract/workshop-sessions.ts'

export interface WaveS4Deps {
  readonly hubStore: HubSubViewStore
  /** 培养卡 2026-12-09 S3：事故现场划选入口的目标浮层仓（缺省 = 入口不注册）。 */
  readonly inlineCoachingStore?: InlineCoachingStore | undefined
}

/** 挂载 Wave S4 回合级公司收口摘要。 */
export function registerWaveS4Ux(ctx: ClientContext, deps: WaveS4Deps): void {
  const returnToMain = trackReturnToMain(ctx)
  ctx.inject(['uiConversation', 'slots', 'sidebarRight'], (scoped) => {
    scoped.effect(
      () => scoped.uiConversation.events.register(companyTurnSummaryDefinition),
      'company-pack: turn summary definition',
    )

    // 培养卡 S3：划选已完成的助手回复 ⇒ 选区旁浮出「培养 <角色>」（与官方 message-quotes 共存，BUG-669）。
    if (deps.inlineCoachingStore !== undefined) {
      const coachingStore = deps.inlineCoachingStore
      const openInlineCoaching = (
        req: { readonly sessionId: SessionId; readonly defaultRole: Parameters<typeof coachingStore.open>[0]['defaultRole']; readonly sceneText: string },
      ): void => {
        coachingStore.open(req)
      }
      ctx.inject(['uiConversation', 'slots', 'sessions'], (selScoped) => {
        // 兜底交互：组合里没有 `message-quotes` 时由本包打开选区气泡（有条目时官方先 `open()` 胜出）。
        selScoped.effect(
          () => selScoped.uiConversation.interactions.register({
            id: CULTIVATION_SELECTION_ID,
            onInteraction(request) {
              if (request.trigger !== 'selection') return
              const text = request.readText()
              if (text === null || text.trim() === '') return
              if (isEmbeddedWorkshopSession(request.sessionId)) return
              const snapshot = selScoped.sessions.list.getSnapshot()
              const role = resolveSessionDisplayRole(String(request.sessionId), {
                byId: snapshot.byId,
                projectionsBySession: snapshot.projectionsBySession,
              })
              if (role === undefined) return
              if (!isRoleId(role)) return
              request.open()
            },
          }),
          'company-pack: cultivate selection interaction',
        )
        // 与官方 `quote` 同 key、更低 priority：本包条目赢得渲染，条目内同时保住「引用」并加「培养」。
        registerCompanySlot(
          selScoped.slots as CompanySlotRegistryLike,
          {
            name: 'conversation.chat.text-interaction',
            key: QUOTE_SELECTION_KEY,
            priority: QUOTE_SELECTION_PRIORITY,
            inject: () => ({ openInlineCoaching }),
          },
          CompanyQuoteSelectionAction,
        )
        registerCompanySlot(
          selScoped.slots as CompanySlotRegistryLike,
          {
            name: 'conversation.chat.text-interaction',
            key: CULTIVATION_SELECTION_ID,
            inject: () => ({ openInlineCoaching }),
          },
          CultivationSelectionAction,
        )
      })
    }

    scoped.slots.inject('conversation.chat.turnTail', () =>
      scoped.slots.register({
        name: 'conversation.chat.turnTail',
        id: COMPANY_TURN_TAIL_ID,
        order: 25,
        locale: COMPANY_NS,
        inject: () => ({
          openOps: () => {
            void openOnSessionSurface(scoped.sidebarRight, returnToMain, () => {
              deps.hubStore.select('ops', 'board')
              scoped.sidebarRight.openTab('company-ops')
            })
          },
          openArchive: () => {
            void openOnSessionSurface(scoped.sidebarRight, returnToMain, () => {
              deps.hubStore.select('archive', 'deliverables')
              scoped.sidebarRight.openTab('company-archive')
            })
          },
        }),
      }, CompanyTurnTailCard),
    )
  })
}
