/**
 * Wave S3 总装配：注册左侧全局导航项 `sidebar.panellist`、全局 `main` 面板
 * (`dsh-company-pack/hq`) 以及内嵌培养对话子槽 `company.hq.cultivation.conversation`。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-workspace-files/remote'
import type {} from '@deepseek-ai/dsh-commands/remote'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { createCompanyDataPlane, WORKSPACE_TEXT_PATHS } from '../contract/company-data-plane.ts'
import { workspaceFileExists } from '../contract/cultivation-data.ts'
import { CATALOG_READ_LIMIT, CHARTER_READ_LIMIT, LEDGER_READ_LIMIT, POLICY_LINES_READ_LIMIT } from '../contract/read-limits.ts'
import { COMPANY_NS, type CompanyT } from '../locales.ts'
import type { CreateStartupHandlersFn } from '../contract/startup-types.ts'
import type { HqDomainViews } from '../contract/hq-views.ts'
import type { StartupStore } from '../contract/startup-store.ts'
import type { ComposeIntentStore } from '../contract/compose-intent-store.ts'
import type { DeliverablesFocusStore } from '../contract/deliverables-focus-store.ts'
import type { ViewerSeatsStore } from '../contract/viewer-seats.ts'
import { sessionFileAddress } from '../../lib/deliverables/deliverables-address.ts'
import type { RoleId } from '../../lib/shared/role-copy.ts'
import { asSessionPageFace, type AttentionOpenTarget, type SessionPageFace } from '../contract/attention-history.ts'
import type { AttentionRegistry } from '../contract/attention-registry.ts'
import type { SharedHistorySnapshot } from '../contract/attention-source.ts'
import { makeContextWiring } from '../contract/context-wiring.ts'
import { archivedSessionIdsFromContext, pickCompanySessionTarget, resolveRootSessionId, safeCompanyWorkspaceId } from '../contract/workspace-text.ts'
import { registerCompanySlot, type CompanySlotRegistryLike } from '../contract/company-slot-register.ts'
import {
  COMPANY_CHARTER_RPC_CHANNEL,
  type CompanyIdentityPatch,
  type PolicyLineCasPatch,
} from '../../lib/company/charter-edit.ts'
import { warnUnlessAbort } from '../../lib/shared/error-message.ts'
import type { CharterWorkspaceReadResult } from './hq-loaders.ts'
import type { SaveResult } from '../contract/startup-types.ts'
import { openOnSessionSurface } from '../contract/sidebar-right-guard.ts'
import { createCompanyToastSource, type CompanyToastSource } from './company-toast.tsx'
import type { InlineCoachingRequest, InlineCoachingStore } from './inline-coaching-overlay.tsx'
import { companyMotionAddress, companyRoleAddress } from '../contract/resource-addresses.ts'
import { asAttentionObservable } from './register-s1-ux.ts'
import { makeMotionResourceReaders } from './company-resources-plumbing.tsx'
import {
  COMPANY_HQ_ARCHIVE_PANEL_ID,
  COMPANY_HQ_CHARTER_PANEL_ID,
  COMPANY_HQ_CULTIVATION_SLOT,
  COMPANY_HQ_PANEL_ID,
  COMPANY_HQ_ROLES_PANEL_ID,
  CompanyCharterIcon,
  CompanyHqIcon,
  CompanyHqPage,
  CompanyRolesIcon,
  HqArchiveFooterAction,
  HqSidebarCount,
  createHqSectionStore,
  HqCultivationConversationSlot,
  type HqFocusTarget,
  type HqSection,
} from './company-hq.tsx'

const PANEL_ID_BY_SECTION: Readonly<Record<HqSection, typeof COMPANY_HQ_PANEL_ID>> = {
  overview: COMPANY_HQ_PANEL_ID,
  ledger: COMPANY_HQ_ARCHIVE_PANEL_ID,
  strategy: COMPANY_HQ_CHARTER_PANEL_ID,
  cultivation: COMPANY_HQ_ROLES_PANEL_ID,
}

interface ClientConnectionRpcLike {
  readonly rpc?: {
    call(
      channel: string,
      endpoint: string,
      payload: unknown,
      signal?: AbortSignal,
    ): Promise<
      | { readonly ok: true; readonly value: unknown }
      | { readonly ok: false; readonly error: { readonly code?: unknown; readonly message?: unknown } }
    >
  }
}

type CharterRpcErrorKey =
  | 'hq.charter.err.forbidden'
  | 'hq.charter.err.workspaceNotAllowed'
  | 'hq.charter.err.writeBlocked'
  | 'hq.charter.err.staleCas'
  | 'hq.charter.err.complexClause'
  | 'hq.charter.err.unanchored'
  | 'hq.charter.err.ambiguous'
  | 'hq.charter.err.invalidInput'
  | 'hq.charter.err.unreadable'
  | 'hq.charter.err.writeFailed'
  | 'hq.charter.err.generic'

/** Localize a `/company-charter` RPC failure by its typed error code (generic message fallback). */
export function formatCharterRpcError(
  t: (key: CharterRpcErrorKey, params?: Record<string, string>) => string,
  error: { readonly code?: unknown; readonly message?: unknown },
): string {
  const code = typeof error.code === 'string' ? error.code : ''
  switch (code) {
    case 'company/forbidden': return t('hq.charter.err.forbidden')
    case 'company/workspace-not-allowed': return t('hq.charter.err.workspaceNotAllowed')
    case 'company/write-blocked': return t('hq.charter.err.writeBlocked')
    case 'company/stale-cas': return t('hq.charter.err.staleCas')
    case 'company/complex-clause': return t('hq.charter.err.complexClause')
    case 'company/unanchored': return t('hq.charter.err.unanchored')
    case 'company/ambiguous': return t('hq.charter.err.ambiguous')
    case 'company/unreadable': return t('hq.charter.err.unreadable')
    case 'company/write-failed': return t('hq.charter.err.writeFailed')
    case 'company/invalid-input':
    case 'company/bad-request':
    case 'company/roundtrip-failed':
      return t('hq.charter.err.invalidInput')
    default: {
      const msg = typeof error.message === 'string' && error.message.trim() !== ''
        ? error.message
        : code || 'unknown'
      return t('hq.charter.err.generic', { message: msg })
    }
  }
}

/** Resolve a live client RPC call surface from a Cordis context without taking a hard dependency. */
export function readClientConnection(carrier: unknown): ClientConnectionRpcLike | undefined {
  if (typeof carrier !== 'object' || carrier === null) return undefined
  const getter: unknown = Reflect.get(carrier, 'get')
  if (typeof getter !== 'function') return undefined
  const conn: unknown = Reflect.apply(getter, carrier, ['connection'])
  if (typeof conn !== 'object' || conn === null) return undefined
  const rpc: unknown = Reflect.get(conn, 'rpc')
  if (typeof rpc !== 'object' || rpc === null) return undefined
  const callFn: unknown = Reflect.get(rpc, 'call')
  if (typeof callFn !== 'function') return undefined
  return {
    rpc: {
      call: (channel, endpoint, payload, signal) =>
        Reflect.apply(callFn, rpc, [channel, endpoint, payload, signal]) as ReturnType<NonNullable<ClientConnectionRpcLike['rpc']>['call']>,
    },
  }
}

/** Narrow an untyped RPC read result into the four-field charter bundle shape. */
export function parseCharterBundleResult(raw: unknown): CharterWorkspaceReadResult | null {
  if (typeof raw !== 'object' || raw === null) return null
  const companyRawText: unknown = Reflect.get(raw, 'companyRawText')
  const policyRawText: unknown = Reflect.get(raw, 'policyRawText')
  const companyTruncated: unknown = Reflect.get(raw, 'companyTruncated')
  const policyTruncated: unknown = Reflect.get(raw, 'policyTruncated')
  return {
    companyRawText: typeof companyRawText === 'string' ? companyRawText : null,
    companyTruncated: companyTruncated === true,
    policyRawText: typeof policyRawText === 'string' ? policyRawText : null,
    policyTruncated: policyTruncated === true,
  }
}

type ClientRpcSurface = NonNullable<ClientConnectionRpcLike['rpc']>

/** Read the zero-session charter bundle through the host RPC; every transport failure is unavailable. */
export async function readCharterViaRpc(
  rpc: ClientRpcSurface | undefined,
  workspacePath: string,
  signal: AbortSignal,
): Promise<CharterWorkspaceReadResult | null> {
  if (rpc === undefined) return null
  try {
    const res = await rpc.call(COMPANY_CHARTER_RPC_CHANNEL, 'read', { workspacePath }, signal)
    return res.ok ? parseCharterBundleResult(res.value) : null
  } catch (error) {
    warnUnlessAbort('company:hq charter-rpc read', error)
    return null
  }
}

/** Save identity fields through the narrow host RPC and localize typed failures. */
export async function saveCompanyIdentityViaRpc(
  rpc: ClientRpcSurface | undefined,
  workspacePath: string,
  patch: CompanyIdentityPatch,
  t: CompanyT,
): Promise<SaveResult> {
  if (rpc === undefined) return { ok: false, message: t('hq.charter.err.unavailable') }
  try {
    const res = await rpc.call(COMPANY_CHARTER_RPC_CHANNEL, 'patch-identity', { workspacePath, ...patch })
    return res.ok ? { ok: true } : { ok: false, message: formatCharterRpcError(t, res.error) }
  } catch (error) {
    warnUnlessAbort('company:hq charter-rpc patch-identity', error)
    return { ok: false, message: t('hq.charter.err.unavailable') }
  }
}

/** Save one top-level policy line through the narrow host RPC and localize typed failures. */
export async function savePolicyLineViaRpc(
  rpc: ClientRpcSurface | undefined,
  workspacePath: string,
  input: PolicyLineCasPatch,
  t: CompanyT,
): Promise<SaveResult> {
  if (rpc === undefined) return { ok: false, message: t('hq.charter.err.unavailable') }
  try {
    const res = await rpc.call(COMPANY_CHARTER_RPC_CHANNEL, 'patch-policy', { workspacePath, ...input })
    return res.ok ? { ok: true } : { ok: false, message: formatCharterRpcError(t, res.error) }
  } catch (error) {
    warnUnlessAbort('company:hq charter-rpc patch-policy', error)
    return { ok: false, message: t('hq.charter.err.unavailable') }
  }
}

export interface WaveS3Deps {
  readonly attention: AttentionRegistry
  readonly startupStore: StartupStore
  readonly createStartupHandlers: CreateStartupHandlersFn
  readonly hqViews: HqDomainViews
  readonly composeIntentStore?: ComposeIntentStore | undefined
  readonly deliverablesFocusStore?: DeliverablesFocusStore | undefined
  readonly inlineCoachingStore?: InlineCoachingStore | undefined
  readonly viewerSeatsStore?: ViewerSeatsStore | undefined
  /** 打开失败与零会话引导的全局回执（缺省自建，生产由 S1 共享同一份）。 */
  readonly toastSource?: CompanyToastSource | undefined
  /** 可选：跨组件合并 `remote.session.page` 重复冷读请求。 */
  readonly sharePageHistory?: ((raw: SessionPageFace) => SessionPageFace) | undefined
  /** 可选：共享 `createMergedAttentionObservable` 的跨会话历史扫描快照与边界（避免 HQ 冷启动双扫）。 */
  readonly sharedHistory?: ObservableSnapshot<SharedHistorySnapshot> | undefined
  /** 可选：来自 curated preset picker 的默认角色单源快照与写回调（供角色卡片标「默认」与单页一键设为默认）。 */
  readonly defaultRoleStore?: ObservableSnapshot<string> | undefined
  readonly makeDefaultRole?: ((id: string) => Promise<void>) | undefined
}

export interface WaveS3Handle {
  openHq(section?: HqSection, options?: { readonly cultivationRole?: RoleId; readonly focus?: HqFocusTarget }): void
}

/** 挂载 Wave S3 全局「梦之队总部」面板与内嵌培养工坊。 */
function mainViewSessionIdOf(
  byId: Readonly<Record<string, {
    readonly id: SessionId
    readonly origin?: string
    readonly parentId?: unknown
    readonly parentSessionId?: unknown
    readonly retainedBy?: { readonly mainView?: number }
    readonly projectionValues?: { readonly agentPreset?: unknown; readonly subagentCatalog?: unknown }
  } | undefined>>,
  projectionsBySession?: Readonly<Record<string, {
    readonly values?: { readonly agentPreset?: unknown; readonly subagentCatalog?: unknown }
  } | undefined>>,
): SessionId | undefined {
  for (const item of Object.values(byId)) {
    if (item !== undefined && (item.retainedBy?.mainView ?? 0) > 0) {
      const rootId = resolveRootSessionId(byId, String(item.id), projectionsBySession)
      if (rootId !== undefined) return rootId as SessionId
    }
  }
  return undefined
}

export function registerWaveS3Ux(ctx: ClientContext, deps: WaveS3Deps): WaveS3Handle {
  const t = ctx.locale.bind(COMPANY_NS)
  const toastSource = deps.toastSource ?? createCompanyToastSource()
  const hqSectionStore = createHqSectionStore()
  const attentionObservable = asAttentionObservable(deps.attention)
  let openPanelImpl: (
    (section?: HqSection, options?: { readonly cultivationRole?: RoleId; readonly focus?: HqFocusTarget }) => void
  ) | undefined

  ctx.inject(
    ['slots', 'layout', 'sessions', 'uiWorkspace', 'remote.session', 'remote.workspaceFiles', 'remote.commands', 'sidebarRight'],
    (scoped) => {
      const initialSnap = scoped.sessions.list.getSnapshot()
      let lastMainSessionId = mainViewSessionIdOf(initialSnap.byId, initialSnap.projectionsBySession)
      const unsubscribeMainWatcher = scoped.sessions.list.subscribe(() => {
        const snap = scoped.sessions.list.getSnapshot()
        const nextMainSessionId = mainViewSessionIdOf(snap.byId, snap.projectionsBySession)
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
      const {
        leadOf,
        follow,
        cultivationFiles,
        cultivationActions,
        rawFollow,
        readWorkspaceText,
      } = createCompanyDataPlane(scoped, { language: currentLanguage })
      const readLedger = readWorkspaceText(WORKSPACE_TEXT_PATHS.ledger, LEDGER_READ_LIMIT)
      const readCatalog = readWorkspaceText(WORKSPACE_TEXT_PATHS.catalog, CATALOG_READ_LIMIT)
      const readCompanyDoc = readWorkspaceText(WORKSPACE_TEXT_PATHS.company, CHARTER_READ_LIMIT)
      const readPolicyLines = readWorkspaceText(WORKSPACE_TEXT_PATHS.policyLines, POLICY_LINES_READ_LIMIT)
      const liveCharterRpc = (): ClientConnectionRpcLike['rpc'] =>
        readClientConnection(ctx)?.rpc ?? readClientConnection(scoped)?.rpc
      const readCharterByWorkspace = (workspacePath: string, signal: AbortSignal): Promise<CharterWorkspaceReadResult | null> =>
        readCharterViaRpc(liveCharterRpc(), workspacePath, signal)
      const saveCompanyIdentity = (workspacePath: string, patch: CompanyIdentityPatch): Promise<SaveResult> =>
        saveCompanyIdentityViaRpc(liveCharterRpc(), workspacePath, patch, t)
      const savePolicyLine = (workspacePath: string, input: PolicyLineCasPatch): Promise<SaveResult> =>
        savePolicyLineViaRpc(liveCharterRpc(), workspacePath, input, t)
      const returnToChat = (): void => { scoped.layout.selectPanel(null) }
      const rawPage = scoped.remote.session.page
      const pageHistory = typeof rawPage === 'function'
        ? (deps.sharePageHistory ?? asSessionPageFace)(rawPage)
        : undefined
      const notifySurfaceError = (error: unknown): void => {
        const message = error instanceof Error ? error.message : String(error)
        toastSource.notify(t('toast.surfaceOpenFailed', { message }))
      }
      const workspaceItemsOf = (carrier: unknown): readonly unknown[] | undefined => {
        const face = carrier as {
          readonly get?: (name: string) => {
            readonly list?: { readonly getSnapshot?: () => { readonly items?: readonly unknown[] } | undefined }
          } | undefined
        }
        return typeof face.get === 'function' ? face.get('workspaces')?.list?.getSnapshot?.()?.items : undefined
      }
      const contextWiring = makeContextWiring(
        scoped,
        leadOf,
        rawFollow,
        readCatalog,
        returnToChat,
        currentLanguage,
        () => archivedSessionIdsFromContext(ctx),
      )
      const { loadStartup, saveStartup, resetStartup } = deps.createStartupHandlers({
        remote: scoped.remote,
        leadOf,
        readWorkspaceText,
        startupStore: deps.startupStore,
      })

      openPanelImpl = (section?: HqSection, options?: { readonly cultivationRole?: RoleId; readonly focus?: HqFocusTarget }) => {
        if (options?.cultivationRole !== undefined) {
          hqSectionStore.selectCultivationRole(options.cultivationRole)
        } else if (section === 'cultivation') {
          hqSectionStore.selectCultivationRole(null)
        }
        if (options?.focus !== undefined) {
          hqSectionStore.requestFocus(options.focus)
        } else {
          hqSectionStore.clearFocus()
        }
        if (section !== undefined) hqSectionStore.select(section)
        scoped.layout.selectPanel(PANEL_ID_BY_SECTION[section ?? 'overview'])
      }

      const slotRegistry = scoped.slots as CompanySlotRegistryLike
      registerCompanySlot(
        slotRegistry,
        {
          name: 'sidebar.panellist',
          id: COMPANY_HQ_PANEL_ID,
          order: 20,
          label: () => t('hq.panel'),
        },
        CompanyHqIcon,
      )
      registerCompanySlot(
        slotRegistry,
        {
          name: 'sidebar.panellist',
          id: COMPANY_HQ_ROLES_PANEL_ID,
          order: 21,
          label: () => t('hq.panel.roles'),
        },
        CompanyRolesIcon,
      )
      registerCompanySlot(
        slotRegistry,
        {
          name: 'sidebar.panellist',
          id: COMPANY_HQ_CHARTER_PANEL_ID,
          order: 22,
          label: () => t('hq.panel.charter'),
        },
        CompanyCharterIcon,
      )

      // 2026-12-31 (hq-full-screen-ux): Archive holds historical deliverables & ledger,
      // so it lives in the quiet bottom-left footer right above Settings rather than the top rail.
      registerCompanySlot(
        slotRegistry,
        {
          name: 'sidebar.footer.action',
          id: COMPANY_HQ_ARCHIVE_PANEL_ID,
          order: 20,
          label: () => t('hq.panel.archive'),
          inject: () => ({
            selectArchive: () => {
              hqSectionStore.select('ledger')
              scoped.layout.selectPanel(COMPANY_HQ_ARCHIVE_PANEL_ID)
            },
          }),
        },
        HqArchiveFooterAction,
      )

      registerCompanySlot(
        slotRegistry,
        {
          name: 'sidebar.panellist.trailing',
          id: COMPANY_HQ_PANEL_ID,
          inject: () => ({ hooks: { hqPendingCount: hqSectionStore.pendingCount } }),
        },
        HqSidebarCount,
      )

      const motionReaders = makeMotionResourceReaders(scoped.remote.workspaceFiles, leadOf)
      const emptyDefaultRoleStore: ObservableSnapshot<string> = {
        getSnapshot: () => '',
        subscribe: () => () => {},
      }

      const mainPanelInjectFields = () => ({
        hooks: {
          hqSection: hqSectionStore.store,
          cultivationRole: hqSectionStore.cultivationRole,
          hqFocus: hqSectionStore.focusTarget,
          attentionItems: attentionObservable,
          companyScope: hqSectionStore.companyScope,
          defaultRole: deps.defaultRoleStore ?? emptyDefaultRoleStore,
        },
        selectSection: (next: HqSection) => {
          hqSectionStore.select(next)
          scoped.layout.selectPanel(PANEL_ID_BY_SECTION[next])
        },
        selectCultivationRole: (role: RoleId | null) => { hqSectionStore.selectCultivationRole(role) },
        selectCompanyScope: (cwd: string | null) => { hqSectionStore.selectCompanyScope(cwd) },
        clearHqFocus: () => { hqSectionStore.clearFocus() },
        setPendingCount: (count: number) => { hqSectionStore.setPendingCount(count) },
        returnToChat,
        openSession: (target: AttentionOpenTarget) => {
          scoped.uiWorkspace.openSession(target)
          scoped.layout.selectPanel(null)
        },
        startRoleSession: (roleId: RoleId, workspaceId?: string) => {
          // BUG-565：零工作区时 startSession(undefined) 会静默清空主视图——先给出可读引导，留在 HQ。
          const items = workspaceItemsOf(scoped)
          const safeWorkspaceId = safeCompanyWorkspaceId(items, workspaceId)
          if (safeWorkspaceId === undefined) {
            toastSource.notify(t('toast.roleSessionNeedWorkspace'))
            return
          }
          scoped.layout.selectPanel(null)
          scoped.uiWorkspace.startSession(
            safeWorkspaceId as Parameters<typeof scoped.uiWorkspace.startSession>[0],
            { agentPreset: roleId },
          )
        },
        openRoleProfile: (roleId: RoleId, sessionId?: SessionId) => {
          // BUG-547/565：优先 HQ 解析出的主会话，零会话时不得先关 HQ 再静默超时。
          const archived = archivedSessionIdsFromContext(ctx)
          const snapshot = scoped.sessions.list.getSnapshot()
          const targetSessionId = sessionId ?? pickCompanySessionTarget(
            snapshot,
            { archivedSessionIds: [...archived] },
          )?.id
          if (targetSessionId === undefined) {
            toastSource.notify(t('toast.roleProfileNeedSession'))
            return
          }
          void openOnSessionSurface(scoped.sidebarRight, returnToChat, () => {
            scoped.sidebarRight.openResource(companyRoleAddress(roleId, targetSessionId))
          }, notifySurfaceError)
        },
        startStarterMotion: (
          roleId: RoleId,
          prompt: string,
          options?: { readonly force?: boolean; readonly workspaceId?: string },
        ) => {
          // BUG-567：`whenDraftExists:'replace'` 会静默覆盖未发送草稿；先读草稿，非空则交回 HQ 确认。
          if (options?.force !== true) {
            const target = (
              Object.values(scoped.sessions.list.getSnapshot().byId) as ReadonlyArray<{
                readonly id: SessionId
                readonly retainedBy?: { readonly mainView?: number }
              } | undefined>
            ).find(s => s !== undefined && (s.retainedBy?.mainView ?? 0) > 0)
            const binding = target === undefined ? undefined : scoped.sessions.binding(target.id)
            const draft = binding?.ctx.get('conversation')?.input.for(binding.ctx).state.getSnapshot().draft
            if (typeof draft === 'string' && draft.trim() !== '') return 'draft-blocked' as const
          }
          // BUG-566：与 startRoleSession 同口径——零工作区时先引导，不先关 HQ 再静默失败；
          // 同时透传 options.workspaceId，避免异盘停留时在错误工作区启动 Day 0 / 底牌更新。
          const items = workspaceItemsOf(scoped)
          const safeWorkspaceId = safeCompanyWorkspaceId(items, options?.workspaceId)
          if (safeWorkspaceId === undefined) {
            toastSource.notify(t('toast.roleSessionNeedWorkspace'))
            return 'no-workspace' as const
          }
          scoped.layout.selectPanel(null)
          scoped.uiWorkspace.startSession(
            safeWorkspaceId as Parameters<typeof scoped.uiWorkspace.startSession>[0],
            { agentPreset: roleId, prompt, whenDraftExists: 'replace' },
          )
          return 'started' as const
        },
        openMotion: (sessionId: SessionId, slug: string) => {
          void openOnSessionSurface(scoped.sidebarRight, returnToChat, () => {
            scoped.sidebarRight.openResource(companyMotionAddress(sessionId, slug))
          }, notifySurfaceError)
        },
        sessions: scoped.sessions,
        cultivationFiles,
        cultivationActions,
        followEvents: follow,
        readLedger,
        readCatalog,
        readCompanyDoc,
        readPolicyLines,
        ...(liveCharterRpc() === undefined ? {} : {
          readCharterByWorkspace,
          saveCompanyIdentity,
          savePolicyLine,
        }),
        listMotionDrafts: motionReaders.listDrafts,
        readMotionPreview: motionReaders.readFilePreview,
        readMotionFinalFull: motionReaders.readFinalFull,
        ...(deps.makeDefaultRole === undefined ? {} : { makeDefaultRole: deps.makeDefaultRole }),
        readWorkspaceFile: (sessionId: SessionId, path: string, limit: number, signal: AbortSignal) =>
          readWorkspaceText(path, limit)(sessionId, signal),
        workspaceFileExists: (sessionId: SessionId, path: string, signal: AbortSignal) =>
          workspaceFileExists(scoped.remote, leadOf, sessionId, path, signal),
        contextSources: contextWiring.contextSources,
        openContext: contextWiring.openContext,
        openFinal: (sessionId: SessionId, path: string) => {
          void openOnSessionSurface(scoped.sidebarRight, returnToChat, () => {
            scoped.sidebarRight.openResource(sessionFileAddress(sessionId, path))
          }, notifySurfaceError)
        },
        openWorkspaceFile: (sessionId: SessionId, path: string) => {
          void openOnSessionSurface(scoped.sidebarRight, returnToChat, () => {
            scoped.sidebarRight.openResource(sessionFileAddress(sessionId, path))
          }, notifySurfaceError)
        },
        ...(deps.inlineCoachingStore === undefined ? {} : {
          openInlineCoaching: (req: InlineCoachingRequest) => {
            deps.inlineCoachingStore?.open(req)
          },
        }),
        toastSource,
        viewerSeatsStore: deps.viewerSeatsStore,
        pageHistory,
        ...(deps.sharedHistory === undefined ? {} : { sharedHistory: deps.sharedHistory }),
        startupStore: deps.startupStore,
        loadStartup,
        saveStartup,
        resetStartup,
        views: deps.hqViews,
        ...(deps.composeIntentStore === undefined ? {} : { composeIntentStore: deps.composeIntentStore }),
        ...(deps.deliverablesFocusStore === undefined ? {} : { deliverablesFocusStore: deps.deliverablesFocusStore })      })

      const mainPanelInjectFor = (panelSection: HqSection) => () => ({
        ...mainPanelInjectFields(),
        panelSection,
      })

      for (const [key, panelSection] of [
        [COMPANY_HQ_PANEL_ID, 'overview'],
        [COMPANY_HQ_ARCHIVE_PANEL_ID, 'ledger'],
        [COMPANY_HQ_ROLES_PANEL_ID, 'cultivation'],
        [COMPANY_HQ_CHARTER_PANEL_ID, 'strategy'],
      ] as const) {
        registerCompanySlot(
          slotRegistry,
          {
            name: 'main',
            key,
            ...(key === COMPANY_HQ_ROLES_PANEL_ID ? {
              children: {
                [COMPANY_HQ_CULTIVATION_SLOT]: { kind: 'single', scope: 'session' },
                'company.hq.roles.default': { kind: 'single', scope: 'root' },
              },
            } : {}),
            inject: mainPanelInjectFor(panelSection),
          },
          CompanyHqPage,
        )
      }

      registerCompanySlot(
        slotRegistry,
        {
          name: COMPANY_HQ_CULTIVATION_SLOT,
        },
        HqCultivationConversationSlot,
      )

      // Review 02 C: the sidebar trailing total must stay live while the user is in a
      // conversation (only the active main panel is mounted by the layout). This headless
      // instance keeps the exact same pending computation in the `shell.overlay` slot, but
      // returns null after its hooks — no duplicate UI.
      registerCompanySlot(
        slotRegistry,
        {
          name: 'shell.overlay',
          id: 'dsh-company-pack/hq-pending-observer',
          inject: () => ({ ...mainPanelInjectFields(), panelSection: 'overview', headless: true }),
        },
        CompanyHqPage,
      )

      // 管理者首屏 = 梦之队总部（Wave S3）；冷启动落在会话+档案室会让维护者/用户以为「起错了」。
      scoped.effect(() => {
        let cancelled = false
        const land = (): void => {
          if (!cancelled) openPanelImpl?.('overview')
        }
        const frame = window.requestAnimationFrame(() => {
          window.requestAnimationFrame(land)
        })
        return () => {
          cancelled = true
          window.cancelAnimationFrame(frame)
        }
      }, 'company: open Dream Team HQ on cold boot')
    },
  )

  return {
    openHq(section?: HqSection, options?: { readonly cultivationRole?: RoleId; readonly focus?: HqFocusTarget }) {
      openPanelImpl?.(section, options)
    },
  }
}
