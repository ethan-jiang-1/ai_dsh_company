/**
 * 培养「背景」的客户端接线：会话/成品引用 → 可读背景源 + 「打开原文」动作。
 *
 * 2026-11-03 D2/D5：从 `client/index.ts` 抽出（原住 apply 闭包旁）。抽出后可 keyless 直测
 * 三条分支（会话在/不在、subagent parent、文件 stat 失败/抛错），不再靠 whole-client 间接覆盖。
 * 证明边界：不证 slot 注册与 remote 真装配（→ company-client-composition / ui-scene）。
 */
import type { WorkspaceTextRead } from './cultivation-data.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  contextRowsFromStore,
  makeCultivationContextSources,
  type ClientSessionSummaryLike,
  type CultivationContextSources,
  type FollowLike,
} from './cultivation-context-data.ts'
import { cultivationCopyFor, type CultivationLanguage } from './cultivation-actions.ts'
import type { CultivationContext } from '../../lib/cultivation/cultivation-context.ts'
import { sessionFileAddress } from '../../lib/deliverables/deliverables-address.ts'
import { openOnSessionSurface, type MountedSurfaceSnapshot } from './sidebar-right-guard.ts'

/** 背景读/开的最小结构面（两个注入块共用；预检与导航都在容器，领域视图不碰 RPC）。 */
export interface ContextWiringScoped {
  readonly sessions: {
    readonly list: {
      getSnapshot(): {
        readonly byId: Readonly<Record<string, { readonly id: string } & Partial<ClientSessionSummaryLike>>>
      }
    }
    subagentAddress(id: SessionId): unknown
  }
  readonly uiWorkspace: { openSession(target: unknown): void }
  readonly sidebarRight: {
    readonly mounted?: MountedSurfaceSnapshot | undefined
    openResource(address: string): void
  }
  readonly remote: {
    readonly workspaceFiles: {
      stat(agentId: SessionId, path: string, signal: AbortSignal): Promise<{ readonly ok: boolean }>
    }
  }
}

/** 造背景源与「打开原文」（会话查 list/subagentAddress；文件先 stat 再切回会话并开 file resource）。 */
export function makeContextWiring(
  scoped: ContextWiringScoped,
  leadOf: (sessionId: SessionId) => SessionId,
  rawFollow: FollowLike,
  readCatalog: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>,
  returnToMain?: () => void,
  language?: () => CultivationLanguage,
  archivedSessionIds?: () => ReadonlySet<string>,
): {
  readonly contextSources: (sessionId: SessionId) => CultivationContextSources
  readonly openContext: (sessionId: SessionId, context: CultivationContext) => Promise<
    { readonly ok: true } | { readonly ok: false; readonly problem: string }
  >
} {
  const rows = (): ReturnType<typeof contextRowsFromStore> => {
    const fullById: Record<string, ClientSessionSummaryLike> = {}
    for (const [id, entry] of Object.entries(scoped.sessions.list.getSnapshot().byId)) {
      if (
        typeof entry.displayTitle === 'string'
        && typeof entry.running === 'boolean'
        && typeof entry.blank === 'boolean'
        && typeof entry.updatedAt === 'number'
      ) {
        fullById[id] = entry as ClientSessionSummaryLike
      }
    }
    return contextRowsFromStore(fullById)
  }
  const copyOf = () => cultivationCopyFor(language?.() ?? 'zh')
  return {
    contextSources: () => makeCultivationContextSources({
      getSessions: rows,
      follow: rawFollow,
      readCatalog: (sessionId, signal) => readCatalog(sessionId as SessionId, signal),
      language,
      archivedIds: archivedSessionIds,
    }),
    openContext: async (sessionId, context) => {
      const copy = copyOf()
      try {
        if (context.kind === 'session') {
          const state = scoped.sessions.list.getSnapshot()
          const exists = Object.hasOwn(state.byId, context.ref)
            || (context.parentSessionId !== undefined
              && scoped.sessions.subagentAddress(context.ref as SessionId) !== undefined)
          if (!exists) return { ok: false, problem: copy.contextOpenSessionMissing }
          const target = context.parentSessionId === undefined
            ? context.ref
            : { parentSessionId: context.parentSessionId, childSessionId: context.ref, mode: context.mode ?? 'unknown' }
          scoped.uiWorkspace.openSession(target)
          returnToMain?.()
          return { ok: true }
        }
        const lead = leadOf(sessionId)
        const stat = await scoped.remote.workspaceFiles.stat(lead, context.ref, new AbortController().signal)
        if (!stat.ok) return { ok: false, problem: copy.contextOpenFileMissing }
        const outcome = await openOnSessionSurface(
          scoped.sidebarRight,
          returnToMain,
          () => { scoped.sidebarRight.openResource(sessionFileAddress(lead, context.ref)) },
        )
        if (!outcome.ok) throw outcome.error
        return { ok: true }
      } catch (error) {
        return { ok: false, problem: copy.contextOpenFileFailed(error instanceof Error ? error.message : String(error)) }
      }
    },
  }
}
