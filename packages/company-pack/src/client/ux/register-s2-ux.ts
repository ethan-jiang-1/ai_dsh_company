/**
 * Wave S2 + W1 导航与快捷键装配：
 * - 右栏静态页签已从 3 收到 2（作战室 + 档案室），总数 ≤ GuideBody MAX_DESCRIBED_ENTRIES(4)，
 *   直接回归 DSH 原生 `GuideBody`（R20 居中胶囊 + 原生上游工具 + 快捷键），撤掉全页 chain 覆写；
 * - 保留 `inputTriggers` `@` 公司角色补全源；
 * - 保留 `shortcuts` Alt+Shift+1/2/3 全局快捷键。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-client-ui-input-trigger/client'
import type {} from '@deepseek-ai/dsh-client-shortcuts/client'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { COMPANY_NS } from '../locales.ts'
import { readPresetOf } from '../ui/RoleBadge.tsx'
import { isEmbeddedWorkshopSession } from './workshop-sessions.ts'
import type { HubSubViewStore } from '../tabs/hub-subview-store.ts'
import { trackReturnToMain } from '../wiring/sidebar-right-guard.ts'
import {
  createCompanyRoleTriggerSource,
  registerCompanyShortcuts,
} from './company-triggers-shortcuts.ts'

export interface WaveS2Deps {
  readonly hubStore: HubSubViewStore
}

export const S2_GUIDE_SLOT_ID = 'company-guide-hub'

/** 挂载角色提及触发器与全局快捷键（右栏引导回归原生 GuideBody）。 */
export function registerWaveS2Ux(ctx: ClientContext, deps: WaveS2Deps): void {
  const t = ctx.locale.bind(COMPANY_NS)
  const returnToMain = trackReturnToMain(ctx)

  ctx.inject(['inputTriggers', 'sessions'], (scoped) => {
    // BUG-549：公司角色补全只属于公司角色会话；standard 会话与内嵌培养工坊不泄漏公司语义。
    const canSuggestRoles = (sessionId: SessionId): boolean => {
      if (isEmbeddedWorkshopSession(sessionId)) return false
      const preset = readPresetOf(scoped.sessions.list, sessionId)
      return preset !== null && isRoleId(preset)
    }
    scoped.effect(
      () => scoped.inputTriggers.registerSource(createCompanyRoleTriggerSource(t, canSuggestRoles)),
      'company-pack: @ role trigger',
    )
  })

  ctx.inject(['shortcuts', 'sidebarRight'], (scoped) => {
    scoped.effect(
      () => registerCompanyShortcuts(scoped.shortcuts, {
        sidebarRight: scoped.sidebarRight,
        hubStore: deps.hubStore,
        t,
        returnToMain,
      }),
      'company-pack: fixed shortcuts',
    )
  })
}
