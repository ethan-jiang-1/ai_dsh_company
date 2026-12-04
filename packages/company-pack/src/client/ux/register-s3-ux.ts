/**
 * Wave S3 总装配：注册左侧全局导航项 `sidebar.panellist`、全局 `main` 面板
 * (`dsh-company-pack/hq`) 以及内嵌培养对话子槽 `company.hq.cultivation.conversation`。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-workspace-files/remote'
import type {} from '@deepseek-ai/dsh-commands/remote'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { createCompanyDataPlane, WORKSPACE_TEXT_PATHS } from '../data/company-data-plane.ts'
import { CATALOG_READ_LIMIT, LEDGER_READ_LIMIT } from '../data/read-limits.ts'
import { COMPANY_NS } from '../locales.ts'
import { createStartupHandlers } from '../startup/startup-handlers.ts'
import type { StartupStore } from '../startup/startup-store.ts'
import type { ComposeIntentStore } from '../cultivation/compose-intent-store.ts'
import type { DeliverablesFocusStore } from '../tabs/deliverables-focus-store.ts'
import { sessionFileAddress } from '../../lib/deliverables/deliverables-address.ts'
import type { RoleId } from '../../lib/shared/role-copy.ts'
import { asSessionPageFace, type AttentionOpenTarget } from '../presence/attention-history.ts'
import type { AttentionRegistry } from '../wiring/attention-registry.ts'
import { makeContextWiring, type ContextWiringScoped } from '../wiring/context-wiring.ts'
import { archivedSessionIdsFromContext } from '../data/workspace-text.ts'
import { openOnSessionSurface } from '../wiring/sidebar-right-guard.ts'
import { companyMotionAddress, companyRoleAddress } from './company-resources.tsx'
import { asAttentionObservable } from './register-s1-ux.ts'
import {
  COMPANY_HQ_CULTIVATION_SLOT,
  COMPANY_HQ_PANEL_ID,
  CompanyHqIcon,
  CompanyHqPage,
  createHqSectionStore,
  HqCultivationConversationSlot,
  type HqSection,
} from './company-hq.tsx'

export interface WaveS3Deps {
  readonly attention: AttentionRegistry
  readonly startupStore: StartupStore
  readonly composeIntentStore?: ComposeIntentStore | undefined
  readonly deliverablesFocusStore?: DeliverablesFocusStore | undefined
}

export interface WaveS3Handle {
  openHq(section?: HqSection, options?: { readonly cultivationRole?: RoleId }): void
}

/** 挂载 Wave S3 全局「梦之队总部」面板与内嵌培养工坊。 */
function mainViewSessionIdOf(byId: Readonly<Record<string, { readonly id: SessionId; readonly origin?: string; readonly retainedBy?: { readonly mainView?: number } } | undefined>>): SessionId | undefined {
  for (const item of Object.values(byId)) {
    if (item !== undefined && item.origin !== 'subagent' && (item.retainedBy?.mainView ?? 0) > 0) {
      return item.id
    }
  }
  return undefined
}

export function registerWaveS3Ux(ctx: ClientContext, deps: WaveS3Deps): WaveS3Handle {
  const t = ctx.locale.bind(COMPANY_NS)
  const hqSectionStore = createHqSectionStore()
  const attentionObservable = asAttentionObservable(deps.attention)
  let openPanelImpl: ((section?: HqSection, options?: { readonly cultivationRole?: RoleId }) => void) | undefined

  ctx.inject(
    ['slots', 'layout', 'sessions', 'uiWorkspace', 'remote.session', 'remote.workspaceFiles', 'remote.commands', 'sidebarRight'],
    (scoped) => {
      let lastMainSessionId = mainViewSessionIdOf(scoped.sessions.list.getSnapshot().byId)
      const unsubscribeMainWatcher = scoped.sessions.list.subscribe(() => {
        const nextMainSessionId = mainViewSessionIdOf(scoped.sessions.list.getSnapshot().byId)
        if (nextMainSessionId === undefined) return
        if (lastMainSessionId !== undefined && nextMainSessionId !== lastMainSessionId) {
          hqSectionStore.selectCultivationRole(null)
        }
        lastMainSessionId = nextMainSessionId
      })
      const cleanup = (): void => {
        unsubscribeMainWatcher()
        openPanelImpl = undefined
      }
      scoped.effect(() => cleanup)
      const currentLanguage = (): 'zh' | 'en' => (t('meta.language') === 'en' ? 'en' : 'zh')
      const { leadOf, follow, cultivationFiles, cultivationActions, rawFollow, readWorkspaceText } = createCompanyDataPlane(scoped, { language: currentLanguage })
      const readLedger = readWorkspaceText(WORKSPACE_TEXT_PATHS.ledger, LEDGER_READ_LIMIT)
      const readCatalog = readWorkspaceText(WORKSPACE_TEXT_PATHS.catalog, CATALOG_READ_LIMIT)
      const returnToChat = (): void => { scoped.layout.selectPanel(null) }
      const contextWiring = makeContextWiring(
        scoped as unknown as ContextWiringScoped,
        leadOf,
        rawFollow,
        readCatalog,
        returnToChat,
        currentLanguage,
        () => archivedSessionIdsFromContext(ctx),
      )
      const { loadStartup, saveStartup, resetStartup } = createStartupHandlers({
        remote: scoped.remote,
        leadOf,
        readWorkspaceText,
        startupStore: deps.startupStore,
      })

      openPanelImpl = (section?: HqSection, options?: { readonly cultivationRole?: RoleId }) => {
        if (options?.cultivationRole !== undefined) {
          hqSectionStore.selectCultivationRole(options.cultivationRole)
        } else if (section === 'cultivation') {
          hqSectionStore.selectCultivationRole(null)
        }
        if (section !== undefined) hqSectionStore.select(section)
        scoped.layout.selectPanel(COMPANY_HQ_PANEL_ID)
      }

      scoped.slots.inject('sidebar.panellist', () =>
        scoped.slots.register({
          name: 'sidebar.panellist',
          id: COMPANY_HQ_PANEL_ID,
          order: 20,
          locale: COMPANY_NS,
          label: () => t('hq.panel'),
        }, CompanyHqIcon),
      )

      scoped.slots.inject('main', () =>
        scoped.slots.register({
          name: 'main',
          key: COMPANY_HQ_PANEL_ID,
          locale: COMPANY_NS,
          children: {
            [COMPANY_HQ_CULTIVATION_SLOT]: { kind: 'single', scope: 'session' },
          },
          inject: () => ({
            hooks: {
              hqSection: hqSectionStore.store,
              cultivationRole: hqSectionStore.cultivationRole,
              attentionItems: attentionObservable,
            },
            selectSection: (next: HqSection) => { hqSectionStore.select(next) },
            selectCultivationRole: (role: RoleId | null) => { hqSectionStore.selectCultivationRole(role) },
            returnToChat,
            openSession: (target: AttentionOpenTarget) => {
              scoped.uiWorkspace.openSession(target)
              scoped.layout.selectPanel(null)
            },
            startRoleSession: (roleId: RoleId) => {
              scoped.layout.selectPanel(null)
              void scoped.uiWorkspace.startSession(undefined, { agentPreset: roleId })
            },
            openRoleProfile: (roleId: RoleId) => {
              const targetSessionId = Object.values(scoped.sessions.list.getSnapshot().byId).find(
                s => s !== undefined && (s.retainedBy?.mainView ?? 0) > 0,
              )?.id
              openOnSessionSurface(scoped.sidebarRight, returnToChat, () => {
                scoped.sidebarRight.openResource(companyRoleAddress(roleId, targetSessionId))
              })
            },
            startStarterMotion: (roleId: RoleId, prompt: string) => {
              scoped.layout.selectPanel(null)
              void scoped.uiWorkspace.startSession(undefined, { agentPreset: roleId, prompt, whenDraftExists: 'replace' })
            },
            openMotion: (sessionId: SessionId, slug: string) => {
              openOnSessionSurface(scoped.sidebarRight, returnToChat, () => {
                scoped.sidebarRight.openResource(companyMotionAddress(sessionId, slug))
              })
            },
            sessions: scoped.sessions,
            cultivationFiles,
            cultivationActions,
            followEvents: follow,
            readLedger,
            readCatalog,
            contextSources: contextWiring.contextSources,
            openContext: contextWiring.openContext,
            openFinal: (sessionId: SessionId, path: string) => {
              openOnSessionSurface(scoped.sidebarRight, returnToChat, () => {
                scoped.sidebarRight.openResource(sessionFileAddress(sessionId, path))
              })
            },
            pageHistory: typeof scoped.remote.session.page === 'function'
              ? asSessionPageFace(scoped.remote.session.page)
              : undefined,
            startupStore: deps.startupStore,
            loadStartup,
            saveStartup,
            resetStartup,
            ...(deps.composeIntentStore === undefined ? {} : { composeIntentStore: deps.composeIntentStore }),
            ...(deps.deliverablesFocusStore === undefined ? {} : { deliverablesFocusStore: deps.deliverablesFocusStore }),
          }),
        }, CompanyHqPage),
      )

      scoped.slots.inject(COMPANY_HQ_CULTIVATION_SLOT, () =>
        scoped.slots.register({
          name: COMPANY_HQ_CULTIVATION_SLOT,
        }, HqCultivationConversationSlot),
      )
    },
  )

  return {
    openHq(section?: HqSection, options?: { readonly cultivationRole?: RoleId }) {
      openPanelImpl?.(section, options)
    },
  }
}
