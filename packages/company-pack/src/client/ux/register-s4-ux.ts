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
  CultivationSelectionAction,
} from './cultivation-selection-action.tsx'
import type { InlineCoachingStore } from './inline-coaching-overlay.tsx'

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

    // 培养卡 S3：划选已完成的助手回复 ⇒ 选区旁浮出「培养 <角色>」（官方 message-quotes 同构注册）。
    if (deps.inlineCoachingStore !== undefined) {
      const coachingStore = deps.inlineCoachingStore
      scoped.effect(
        () => scoped.uiConversation.interactions.register({
          id: CULTIVATION_SELECTION_ID,
          onInteraction(request) {
            if (request.trigger !== 'selection' || request.readText() === null) return
            request.open()
          },
        }),
        'company-pack: cultivate selection interaction',
      )
      registerCompanySlot(
        scoped.slots as CompanySlotRegistryLike,
        {
          name: 'conversation.chat.text-interaction',
          key: CULTIVATION_SELECTION_ID,
          inject: () => ({
            openInlineCoaching: (req: { readonly sessionId: SessionId; readonly defaultRole: Parameters<typeof coachingStore.open>[0]['defaultRole']; readonly sceneText: string }) => {
              coachingStore.open(req)
            },
          }),
        },
        CultivationSelectionAction,
      )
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
