/**
 * Wave S2 + V6.5 Slice 2 导航、今日案头与快捷键装配：
 * - `sidebar.right.tab.guide` chain 槽：公司会话呈「今日案头」（待拍板、近期终稿、Day 0 软提示与低压原始文件链），
 *   非公司 `standard` 会话与内嵌培养工坊零泄漏公司语义；
 * - `inputTriggers`：`@` 公司角色补全源；
 * - `shortcuts`：Alt+Shift+1/2/3 全局快捷键。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-client-ui-input-trigger/client'
import type {} from '@deepseek-ai/dsh-client-shortcuts/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { AttentionItem } from '../../lib/presence/attention.ts'
import { isRoleId, type RoleId } from '../../lib/shared/role-copy.ts'
import { sessionFileAddress } from '../../lib/deliverables/deliverables-address.ts'
import type { WorkspaceTextRead } from '../contract/cultivation-data.ts'
import { FALLBACK_IDENTITY, type CompanyIdentity, type CompanyIdentityStore } from '../contract/company-identity.ts'
import { COMPANY_NS } from '../locales.ts'
import { readPresetOf } from '../contract/RoleBadge.tsx'
import { isEmbeddedWorkshopSession } from '../contract/workshop-sessions.ts'
import { resolveRootSessionId } from '../contract/workspace-text.ts'
import type { HubSubViewStore } from '../contract/hub-subview-store.ts'
import { openOnSessionSurface, trackReturnToMain } from '../contract/sidebar-right-guard.ts'
import { registerCompanySlot, type CompanySlotRegistryLike } from '../contract/company-slot-register.ts'
import type { HqSection } from './company-hq.tsx'
import { CompanyGuideHub } from './company-guide.tsx'
import {
  COMPANY_DAY0_DOCK_ID,
  COMPANY_INPUT_PLACEHOLDER_ID,
  CompanyDay0ComposerDock,
  CompanyInputPlaceholder,
} from './onboarding-ux.tsx'
import {
  createCompanyRoleTriggerSource,
  openSplitPreset,
  registerCompanyShortcuts,
  type SplitPresetId,
} from './company-triggers-shortcuts.ts'

export interface WaveS2Deps {
  readonly hubStore: HubSubViewStore
  readonly attentionObservable?: ObservableSnapshot<readonly Pick<AttentionItem, 'kind'>[]> | undefined
  readonly identityStore?: CompanyIdentityStore | undefined
  readonly readCatalog?: ((sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>) | undefined
  readonly openHq?: ((section?: HqSection) => void) | undefined
}

export const S2_GUIDE_SLOT_ID = 'company-guide-hub'

const EMPTY_ATTENTION_ITEMS: readonly Pick<AttentionItem, 'kind'>[] = []
const EMPTY_ATTENTION_OBSERVABLE: ObservableSnapshot<readonly Pick<AttentionItem, 'kind'>[]> = {
  getSnapshot: () => EMPTY_ATTENTION_ITEMS,
  subscribe: () => () => {},
}

const FALLBACK_IDENTITY_OBSERVABLE: ObservableSnapshot<CompanyIdentity> = {
  getSnapshot: () => FALLBACK_IDENTITY,
  subscribe: () => () => {},
}

function asIdentityObservable(store: CompanyIdentityStore): ObservableSnapshot<CompanyIdentity> {
  return {
    getSnapshot: () => store.get(),
    subscribe: listener => store.subscribe(listener),
  }
}

function mainViewSessionIdFromById(
  byId: Readonly<Record<string, { readonly id: SessionId; readonly retainedBy?: { readonly mainView?: number } } | undefined>>,
): SessionId | undefined {
  return Object.values(byId).find((s): s is { readonly id: SessionId; readonly retainedBy?: { readonly mainView?: number } } =>
    s !== undefined && (s.retainedBy?.mainView ?? 0) > 0)?.id
}

/** 挂载今日案头右栏空态、角色提及触发器与全局快捷键。 */
export function registerWaveS2Ux(ctx: ClientContext, deps: WaveS2Deps): void {
  const t = ctx.locale.bind(COMPANY_NS)
  const returnToMain = trackReturnToMain(ctx)

  const controlPresetOf = (list: Parameters<typeof readPresetOf>[0], sessionId: SessionId): string | null => {
    if (isEmbeddedWorkshopSession(sessionId)) return null
    const snapshot = list.getSnapshot() as {
      readonly byId: Parameters<typeof resolveRootSessionId>[0]
      readonly projectionsBySession?: Parameters<typeof resolveRootSessionId>[2]
    }
    const rootId = resolveRootSessionId(snapshot.byId, sessionId, snapshot.projectionsBySession) ?? sessionId
    return readPresetOf(list, rootId as SessionId)
  }
  const isCompanyControlSession = (list: Parameters<typeof readPresetOf>[0], sessionId: SessionId): boolean => {
    const preset = controlPresetOf(list, sessionId)
    return preset !== null && isRoleId(preset)
  }

  ctx.inject(['inputTriggers', 'sessions'], (scoped) => {
    // BUG-549：公司角色补全只属于公司角色会话；standard 会话与内嵌培养工坊不泄漏公司语义。
    const canSuggestRoles = (sessionId: SessionId): boolean => isCompanyControlSession(scoped.sessions.list, sessionId)
    const currentRoleOf = (sessionId: SessionId): RoleId | null => {
      const preset = controlPresetOf(scoped.sessions.list, sessionId)
      return preset !== null && isRoleId(preset) ? preset : null
    }
    scoped.effect(
      () => scoped.inputTriggers.registerSource(createCompanyRoleTriggerSource(t, canSuggestRoles, currentRoleOf)),
      'company-pack: @ role trigger',
    )
  })

  ctx.inject(['slots', 'sessions'], (scoped) => {
    const slotRegistry = scoped.slots as CompanySlotRegistryLike
    registerCompanySlot(
      slotRegistry,
      {
        name: 'conversation.input.placeholder',
        id: COMPANY_INPUT_PLACEHOLDER_ID,
        priority: 0,
        select: (owner: { readonly sessionId: SessionId }) =>
          isCompanyControlSession(scoped.sessions.list, owner.sessionId) ? true : null,
      },
      CompanyInputPlaceholder,
    )
    registerCompanySlot(
      slotRegistry,
      {
        name: 'conversation.input.dock',
        id: COMPANY_DAY0_DOCK_ID,
        order: 25,
        inject: (sessionId: SessionId) => ({
          focusComposer: () => {
            const binding = scoped.sessions.binding(sessionId)
            binding?.ctx.get('conversation')?.input.for(binding.ctx).focus()
          },
        }),
      },
      CompanyDay0ComposerDock,
    )
  })

  ctx.inject(['shortcuts', 'sidebarRight', 'sessions'], (scoped) => {
    const canOpen = (): boolean => {
      const targetId = scoped.sidebarRight.mounted.getSnapshot()
        ?? mainViewSessionIdFromById(scoped.sessions.list.getSnapshot().byId)
      return targetId !== undefined && isCompanyControlSession(scoped.sessions.list, targetId)
    }
    scoped.effect(
      () => registerCompanyShortcuts(scoped.shortcuts, {
        sidebarRight: scoped.sidebarRight,
        hubStore: deps.hubStore,
        t,
        returnToMain,
        canOpen,
        ...(deps.openHq === undefined ? {} : { openHq: deps.openHq }),
      }),
      'company-pack: fixed shortcuts',
    )
  })

  ctx.inject(['slots', 'sidebarRight', 'sidebarRightTabs', 'sessions'], (scoped) => {
    const guideEntries = {
      getSnapshot: () => scoped.sidebarRightTabs.guide(),
      subscribe: (listener: () => void) => scoped.sidebarRightTabs.subscribe(listener),
    }
    const identityObservable = deps.identityStore === undefined
      ? FALLBACK_IDENTITY_OBSERVABLE
      : asIdentityObservable(deps.identityStore)
    const attentionObservable = deps.attentionObservable ?? EMPTY_ATTENTION_OBSERVABLE

    registerCompanySlot(
      scoped.slots as CompanySlotRegistryLike,
      {
        name: 'sidebar.right.tab.guide',
        id: S2_GUIDE_SLOT_ID,
        priority: 0,
        // 仅命中公司会话：非公司 standard 会话与内嵌培养工坊返回 null（DSH chain 槽仅认 null 为放弃，见 scoped-slots.tsx:1474），
        // 让渡给 DSH 0.2.2 原生 GuideBody（含快捷键/固定项/More 卡片；BUG-593）。
        select: () => {
          const sid = scoped.sidebarRight.mounted.getSnapshot()
            ?? mainViewSessionIdFromById(scoped.sessions.list.getSnapshot().byId)
          if (sid === undefined) return true
          if (isEmbeddedWorkshopSession(sid)) return null
          const preset = controlPresetOf(scoped.sessions.list, sid)
          return preset === null || isRoleId(preset) ? true : null
        },
        inject: () => ({
          hooks: {
            guideEntries,
            attentionItems: attentionObservable,
            identity: identityObservable,
          },
          openSplit: (preset: SplitPresetId) => { openSplitPreset(scoped.sidebarRight, deps.hubStore, preset) },
          ...(deps.readCatalog === undefined ? {} : { readCatalog: deps.readCatalog }),
          openFinal: (sessionId: SessionId, path: string) => {
            void openOnSessionSurface(scoped.sidebarRight, returnToMain, () => {
              scoped.sidebarRight.openResource(sessionFileAddress(sessionId, path))
            })
          },
          ...(deps.openHq === undefined ? {} : { openHq: deps.openHq }),
          // BUG-1251：与其它 attention 入口同判据——先选作战室 attention 子视图再开 tab。
          selectAttention: () => { deps.hubStore.select('ops', 'attention') },
        }),
      },
      CompanyGuideHub,
    )
  })
}
