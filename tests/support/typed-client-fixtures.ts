/**
 * Typed client-side test fixture builders (`tests/support/typed-client-fixtures.ts`).
 *
 * Strictly separated from host fixtures so `@deepseek-ai/dsh-api-session-controller/client`'s
 * Cordis `Context.sessions: ISessions` augmentation never collides with host `SessionStore`.
 * Zero `as never`, zero `as unknown as`, zero `as any`.
 */
import type { ComponentProps } from 'react'
import type { SessionId, SessionOrigin } from '@deepseek-ai/dsh-session/types'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { PartialArguments } from '@deepseek-ai/dsh-util-values'
import type { AttentionBadgeItem } from '../../packages/company-pack/src/client/contract/attention-source.ts'
import type { StartupHandlersRemote } from '../../packages/company-pack/src/client/contract/startup-types.ts'
import type { CompanyKey, CompanyT } from '../../packages/company-pack/src/client/locales.ts'
import type { SignoffToolView } from '../../packages/company-pack/src/client/ux/signoff-card.tsx'
import { translateWithLocaleRuntime } from './company-slot-runtime.ts'
import { asSessionId } from './dsh-contract-fixtures.ts'
import {
  makeSessionListState,
  makeSessionsHook,
  makeSessionSummary,
  type CompanySessionProjectionValues,
} from './dsh-client-contract-fixtures.ts'

export {
  asSessionId,
  makeSessionListState,
  makeSessionsHook,
  makeSessionSummary,
  type CompanySessionProjectionValues,
}

/** Real DSH `LocaleRuntime`-backed `CompanyT` with zero casts. */
export function makeCompanyT(dict: Readonly<Record<CompanyKey, string>>): CompanyT {
  return translateWithLocaleRuntime(dict)
}

/** Real upstream `SidebarRightTabInfo` builder with zero `as never` / `as unknown as`. */
export function makeSidebarTabInfo(
  contentId = 'dsh-company-pack/tab',
  options?: {
    readonly tabId?: string
    readonly paneId?: string
    readonly kind?: string
    readonly title?: string
    readonly isFloating?: boolean
    readonly expanded?: boolean
    readonly fullscreen?: boolean
    readonly visible?: boolean
    readonly signal?: AbortSignal
  },
): SidebarRightTabInfo {
  const signal = options?.signal ?? new AbortController().signal
  const isFloating = options?.isFloating ?? false
  const paneId = (options?.paneId ?? (isFloating ? 'float-1' : 'pane-1')) as SidebarRightTabInfo['panel']['id']
  const tabId = (options?.tabId ?? 'tab-1') as SidebarRightTabInfo['tab']['id']
  return {
    sidebar: {
      expanded: options?.expanded ?? true,
      fullscreen: options?.fullscreen ?? false,
    },
    panel: {
      id: paneId,
      isFloating,
    },
    tab: {
      id: tabId,
      kind: options?.kind ?? contentId,
      title: options?.title ?? 'Test Tab',
      contentId,
      visible: options?.visible ?? true,
      navigation: { address: contentId, params: undefined, revision: 1 },
      signal,
      actions: {
        bindCommands: () => () => {},
        openResource: () => {},
        openTab: () => {},
        close: () => {},
      },
    },
  }
}

/** Typed selector hook matching `InjectFace` `useAttentionItems`. */
export function makeAttentionItemsHook(
  items: readonly AttentionBadgeItem[],
): <S>(selector: (value: readonly AttentionBadgeItem[]) => S) => S {
  return selector => selector(items)
}

/** Typed `useSessions` hook built from plain `byId` / `projectionsBySession` maps. */
export function makeSessionsMapHook(input: {
  readonly byId?: Readonly<Record<string, {
    readonly id?: string
    readonly running?: boolean
    readonly cwd?: string
    readonly parentId?: SessionId
    readonly origin?: SessionOrigin
    readonly blank?: boolean
    readonly title?: string
    readonly displayTitle?: string
    readonly updatedAt?: number
    readonly projectionValues?: CompanySessionProjectionValues
  }>>
  readonly projectionsBySession?: Readonly<Record<string, { readonly values?: CompanySessionProjectionValues }>>
  readonly phase?: SessionListState['phase']
}): <S>(selector: (state: SessionListState) => S) => S {
  const byId = input.byId ?? {}
  const proj = input.projectionsBySession ?? {}
  const allIds = new Set<string>([...Object.keys(byId), ...Object.keys(proj)])
  const rows = [...allIds].map((id) => {
    const row = byId[id]
    return makeSessionSummary({
      id: row?.id ?? id,
      ...(row?.running === undefined ? {} : { running: row.running }),
      ...(row?.cwd === undefined ? {} : { cwd: row.cwd }),
      ...(row?.parentId === undefined ? {} : { parentId: row.parentId }),
      ...(row?.origin === undefined ? {} : { origin: row.origin }),
      ...(row?.blank === undefined ? {} : { blank: row.blank }),
      ...(row?.title === undefined ? {} : { title: row.title }),
      ...(row?.displayTitle === undefined ? {} : { displayTitle: row.displayTitle }),
      ...(row?.updatedAt === undefined ? {} : { updatedAt: row.updatedAt }),
      ...(row?.projectionValues === undefined ? {} : { projectionValues: row.projectionValues }),
    })
  })
  const flatProj: Record<string, NonNullable<ReturnType<typeof makeSessionSummary>['projectionValues']>> = {}
  for (const [sid, entry] of Object.entries(proj)) {
    if (entry.values !== undefined) flatProj[sid] = entry.values
  }
  return makeSessionsHook(rows, flatProj, input.phase ?? 'ready')
}

export type TeamTaskView = NonNullable<NonNullable<CompanySessionProjectionValues['agentTeam']>['tasks']>[number]
export type TeamTaskId = TeamTaskView['id']

export function asTeamTaskId(raw: string): TeamTaskId {
  return raw as TeamTaskId
}

export function makeTeamTask(id: string, status: TeamTaskView['status'], subject = id): TeamTaskView {
  return {
    id: asTeamTaskId(id),
    subject,
    description: '',
    status,
    blockedBy: [],
    writeScopes: [],
    ready: status === 'pending',
    writeScopeWarnings: [],
    revision: 1,
  }
}

export type RealWorkspaceSnapshot = Parameters<Parameters<PropsRuntime<'sidebar.session.row.hover'>['useWorkspaces']>[0]>[0]

/** Typed `useWorkspaces` selector hook matching upstream `WorkspaceSnapshot` verbatim. */
export function makeWorkspacesHook(input?: {
  readonly items?: RealWorkspaceSnapshot['items']
  readonly archivedSessionIds?: RealWorkspaceSnapshot['archivedSessionIds']
  readonly pinnedSessionIds?: RealWorkspaceSnapshot['pinnedSessionIds']
  readonly phase?: RealWorkspaceSnapshot['phase']
  readonly state?: RealWorkspaceSnapshot['state']
}): <S>(selector: (state: RealWorkspaceSnapshot) => S) => S {
  const state: RealWorkspaceSnapshot = {
    phase: input?.phase ?? 'ready',
    state: input?.state ?? 'idle',
    error: null,
    items: input?.items ?? [],
    archivedSessionIds: input?.archivedSessionIds ?? [],
    pinnedSessionIds: input?.pinnedSessionIds ?? [],
  }
  return selector => selector(state)
}

export type AssistantMessageId = PropsRuntime<'conversation.chat.assistant-actions'>['messageId']

export function asMessageId(raw: string): AssistantMessageId {
  return raw as AssistantMessageId
}

export type StartedToolCallBlock = Extract<ComponentProps<typeof SignoffToolView>, { readonly phase: 'start' }>['block']
export type ToolResultNodeBlock = Extract<ComponentProps<typeof SignoffToolView>, { readonly phase: 'result' }>['block']

export function makeStartedToolCall(input: {
  readonly callId: string
  readonly name: string
  readonly argsRaw: string
  readonly turn?: number
  readonly step?: number
  readonly time?: number
  readonly subCalls?: StartedToolCallBlock['subCalls']
}): StartedToolCallBlock {
  return {
    phase: 'start',
    callId: input.callId,
    name: input.name,
    turn: input.turn ?? 1,
    step: input.step ?? 1,
    time: input.time ?? 0,
    argsRaw: input.argsRaw,
    args: PartialArguments.fromText(input.argsRaw),
    subCalls: input.subCalls ?? [],
  }
}

export function makeToolResultNode(input: {
  readonly callId: string
  readonly name: string
  readonly argsRaw: string
  readonly content: ToolResultNodeBlock['content']
  readonly isError: boolean
  readonly seq?: number
  readonly time?: number
  readonly callTime?: number | null
  readonly error?: { readonly name: string; readonly code: string; readonly reason?: string }
  readonly meta?: unknown
  readonly subCalls?: ToolResultNodeBlock['subCalls']
}): ToolResultNodeBlock {
  return {
    kind: 'tool-result',
    seq: input.seq ?? 1,
    time: input.time ?? 0,
    callId: input.callId,
    name: input.name,
    args: PartialArguments.fromText(input.argsRaw),
    call: { name: input.name, argsRaw: input.argsRaw },
    callTime: input.callTime ?? 0,
    content: [...input.content],
    isError: input.isError,
    ...(input.error === undefined ? {} : { error: input.error }),
    ...(input.meta === undefined ? {} : { meta: input.meta }),
    subCalls: input.subCalls ?? [],
  }
}

function unexpectedStandardHook(): never {
  throw new Error('Unexpected standard slot hook call in unit test')
}

type SessionStandardPropsBase = Omit<PropsRuntime<'sidebar.right.pane.tab'>, 'useTabInfo'>

const UNUSED_INPUT_ACTIONS: SessionStandardPropsBase['inputActions'] = {
  captureInsertion: unexpectedStandardHook,
  insertText: unexpectedStandardHook,
  insertQuote: unexpectedStandardHook,
  setDraft: unexpectedStandardHook,
  persistDraft: unexpectedStandardHook,
  addAttachments: unexpectedStandardHook,
  removeAttachment: unexpectedStandardHook,
  pruneAttachments: unexpectedStandardHook,
  submit: unexpectedStandardHook,
}

/**
 * Complete `SessionStandardProps & GlobalStandardProps` defaults where every unused hook
 * throws loudly at runtime, avoiding partial `as ComponentProps<...>` casts in unit specs.
 * Compile-time checks fail whenever upstream adds a new required standard prop.
 */
export function makeStandardSessionSlotProps(
  sessionId: SessionId,
  overrides?: {
    readonly useSessions?: SessionStandardPropsBase['useSessions']
    readonly useProjection?: SessionStandardPropsBase['useProjection']
    readonly useResource?: SessionStandardPropsBase['useResource']
  },
): SessionStandardPropsBase {
  return {
    sessionId,
    useSession: unexpectedStandardHook,
    useSessionStatus: unexpectedStandardHook,
    useProjection: overrides?.useProjection ?? unexpectedStandardHook,
    useAccess: unexpectedStandardHook,
    useConversation: unexpectedStandardHook,
    useInput: unexpectedStandardHook,
    inputActions: UNUSED_INPUT_ACTIONS,
    useChat: unexpectedStandardHook,
    usePanelInfo: unexpectedStandardHook,
    useContextMenu: unexpectedStandardHook,
    useRemoteAccess: unexpectedStandardHook,
    useSessions: overrides?.useSessions ?? unexpectedStandardHook,
    useSessionRetainInfo: unexpectedStandardHook,
    useSessionAccess: unexpectedStandardHook,
    useWorkspaces: unexpectedStandardHook,
    useWorkspaceAccess: unexpectedStandardHook,
    useDocumentPortal: unexpectedStandardHook,
    useDocumentViewport: unexpectedStandardHook,
    useTheme: unexpectedStandardHook,
    useResource: overrides?.useResource ?? unexpectedStandardHook,
  }
}

export interface TestResourceSnapshot<T> {
  readonly status: 'none' | 'loading' | 'live' | 'failed'
  readonly value: T | undefined
  readonly failure: {
    readonly message: string
    readonly code?: string | undefined
    readonly details?: Readonly<Record<string, unknown>> | undefined
  } | undefined
}

/** Single-protocol `useResource` adapter matching vendor `useResource` test fixtures. */
export function makeProtocolResourceHook<T>(
  read: (address: string) => TestResourceSnapshot<T>,
): SessionStandardPropsBase['useResource'] {
  return ((address: string) => read(address)) as SessionStandardPropsBase['useResource']
}

export function makeStartupRemote(overrides?: {
  readonly workspaceFiles?: Partial<StartupHandlersRemote['workspaceFiles']>
  readonly commands?: Partial<StartupHandlersRemote['commands']>
}): StartupHandlersRemote {
  return {
    workspaceFiles: {
      list: overrides?.workspaceFiles?.list ?? (async () => ({ ok: true as const, value: { entries: [] } })),
      read: overrides?.workspaceFiles?.read ?? (async () => ({ ok: false as const })),
    },
    commands: {
      execute: overrides?.commands?.execute ?? (async () => ({ ok: true as const, value: { result: { kind: 'success', text: 'ok' } } })),
    },
  }
}
