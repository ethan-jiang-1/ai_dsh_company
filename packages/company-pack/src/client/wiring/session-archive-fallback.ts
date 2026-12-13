/**
 * 归档当前会话后的落点与撤销恢复（BUG-573，包内降级；vendor 边界见
 * docs/contracts/client-ui.md §3）。
 *
 * 上游归档动作把当前选中清空（主区回到「选择工作区」），却不动侧栏工作区的展开态；
 * 撤销只把会话实体放回来，选中态与置顶（Host 在归档时同一次写里丢掉 pin）都不恢复。
 * 公司包按公开快照补齐三件事：
 * 1. 归档的正是当前会话 ⇒ 选中同工作区的下一条会话（没有就保持原状，不替用户新建会话）；
 * 2. 撤销（会话离开归档集）后，若主区仍空、或仍停在本兜底自己选中的那条，则重新选中它；
 * 3. 撤销时若该会话归档前是置顶的，重新置顶（pin 与列表位置由 Host 的 pin 接口恢复）。
 *
 * 只在「之前有选中 → 现在没有」这一跳动作；用户自己切换会话、归档别的会话都不触发。
 */

/** 快照里参与判据的会话事实。 */
export interface SessionFact {
  readonly id: string
  /** 有 mainView 引用计数 ⇒ 当前主视图会话。 */
  readonly mainView: number
  /** 子代理会话不参与落点选择。 */
  readonly subagent: boolean
  /** 归档态由 workspaces 快照持有；这里只收编好的结论。 */
  readonly archived: boolean
  /** CSS 隐藏的工坊会话等不得作为归档落点自动切入主视图。 */
  readonly hidden?: boolean | undefined
}

/** 快照里参与判据的工作区事实（会话槽位在归档后仍保留）。 */
export interface WorkspaceFact {
  readonly workspaceId: string
  readonly sessionIds: readonly string[]
}

/**
 * 归档当前会话后的落点：同工作区里紧邻其后的第一条非归档非子代理会话（向后绕回起点）。
 * @param sessions - 会话事实。
 * @param workspace - 归档会话所属工作区（槽位含被归档会话）。
 * @param archivedSessionId - 刚被归档的会话。
 * @returns 目标会话 id；没有合适候选返回 `undefined`。
 */
export function archiveFallbackTarget(
  sessions: readonly SessionFact[],
  workspace: WorkspaceFact | undefined,
  archivedSessionId: string,
): string | undefined {
  if (workspace === undefined) return undefined
  const usable = new Set(sessions
    .filter(session => !session.archived && !session.subagent && session.hidden !== true && session.id !== archivedSessionId)
    .map(session => session.id))
  const index = workspace.sessionIds.indexOf(archivedSessionId)
  const order = index === -1
    ? [...workspace.sessionIds]
    : [...workspace.sessionIds.slice(index + 1), ...workspace.sessionIds.slice(0, index)]
  return order.find(id => usable.has(id))
}

/** 撤销时是否重新选中被归档会话。 */
export interface RestoreSelectionInput {
  /** 该会话撤销时主区是否空着。 */
  readonly mainEmpty: boolean
  /** 主区当前会话；`undefined` = 空。 */
  readonly mainNow: string | undefined
  /** 本兜底在归档时为它自动选中的会话；`undefined` = 当时没有候选。 */
  readonly autoSelected: string | undefined
}

/**
 * 撤销恢复选中的判据：主区空着，或仍停在本兜底自己选中的那条（用户没有另选）。
 * @param input - 判据输入。
 * @returns 需要重新选中时 `true`。
 */
export function shouldRestoreSelection(input: RestoreSelectionInput): boolean {
  if (input.mainEmpty) return true
  return input.autoSelected !== undefined && input.mainNow === input.autoSelected
}

/** 观察窗口：撤销 toast 消失后就不再抢选中。 */
export const RESTORE_WINDOW_MS = 5 * 60 * 1000

/** 归档观察所需的依赖。 */
export interface ArchiveFallbackDeps {
  /** 读当前会话行（`Object.values(sessions.list.getSnapshot().byId)`；只取判据需要的事实）。 */
  readonly readSessions: () => Iterable<{
    readonly id: string
    readonly parentId?: string | undefined
    readonly origin?: string | undefined
    readonly title?: string | undefined
    readonly displayTitle?: string | undefined
    readonly retainedBy?: { readonly mainView?: number } | undefined
  }>
  readonly isHiddenSession?: ((row: {
    readonly id: string
    readonly title?: string | undefined
    readonly displayTitle?: string | undefined
  }) => boolean) | undefined
  /** 读当前工作区快照。 */
  readonly readWorkspaces: () => {
    readonly items: readonly WorkspaceFact[]
    readonly archivedSessionIds: readonly string[]
    readonly pinnedSessionIds: readonly string[]
  }
  readonly openSession: (sessionId: string) => void
  /** Host 置顶（同时把行带回置顶段）；失败只影响恢复，不阻塞观察。 */
  readonly pinSession: (sessionId: string) => void
  /** 当前时间（测试注入）。 */
  readonly now?: () => number
}

/** 一次观察的结论（导出给测试断言；生产由安装器消费）。 */
export interface ArchiveObservation {
  readonly newlyArchived: readonly string[]
  readonly newlyUnarchived: readonly string[]
  readonly mainBefore: string | undefined
  readonly mainNow: string | undefined
  /** 本次观察里「归档的正是当前会话」的集合。 */
  readonly archivedWhileCurrent: readonly string[]
}

/** 归档/撤销状态机（闭包持有，随 fiber dispose 丢弃）。 */
export interface ArchiveFallback {
  /** 在两个快照都更新后调用一次。 */
  observe: () => ArchiveObservation
}

/**
 * 建一台归档观察器。调用方负责在 sessions/workspaces 任一快照变化后（同一拍）调用 `observe`。
 * @param deps - 快照读取与两个动作入口。
 * @returns 观察器。
 */
export function createArchiveFallback(deps: ArchiveFallbackDeps): ArchiveFallback {
  const now = deps.now ?? (() => Date.now())
  let primed = false
  let mainBefore: string | undefined
  let previousArchived = new Set<string>()
  /** 上一拍仍活着时记下的置顶态：Host 在归档同一次写里摘掉 pin，所以必须提前记。 */
  let previousPinned = new Map<string, boolean>()
  /** 归档前是否置顶：撤销时据此恢复 pin。 */
  const pinnedBeforeArchive = new Map<string, boolean>()
  /** 归档当时自动选中的落点，用于区分「用户另选」与「本兜底选的」。 */
  const autoSelectedFor = new Map<string, string>()
  const archivedAt = new Map<string, number>()

  const readFacts = (): {
    sessions: SessionFact[]
    archived: Set<string>
    pinned: Set<string>
    workspaces: readonly WorkspaceFact[]
  } => {
    const snapshot = deps.readWorkspaces()
    const archived = new Set<string>(snapshot.archivedSessionIds)
    const pinned = new Set<string>(snapshot.pinnedSessionIds)
    const sessions: SessionFact[] = Array.from(deps.readSessions())
      .map(row => ({
        id: row.id,
        mainView: row.retainedBy?.mainView ?? 0,
        // BUG-690：分叉根会话（parentId 非空、origin !== subagent）是普通根会话，可作为归档回落目标。
        subagent: row.origin === 'subagent',
        archived: archived.has(row.id),
        hidden: deps.isHiddenSession?.(row) ?? false,
      }))
    return { sessions, archived, pinned, workspaces: snapshot.items }
  }

  const observe = (): ArchiveObservation => {
    const { sessions, archived, pinned, workspaces } = readFacts()
    const mainNow = sessions.find(session => session.mainView > 0)?.id
    const newlyArchived = [...archived].filter(id => !previousArchived.has(id))
    const newlyUnarchived = [...previousArchived].filter(id => !archived.has(id))
    const stamp = now()
    const archivedWhileCurrent = mainBefore !== undefined && mainNow === undefined && archived.has(mainBefore)
      ? [mainBefore]
      : []

    if (!primed) {
      primed = true
      previousArchived = archived
      previousPinned = new Map(sessions.filter(session => !session.archived).map(session => [session.id, pinned.has(session.id)]))
      mainBefore = mainNow
      return { newlyArchived: [], newlyUnarchived: [], mainBefore: undefined, mainNow, archivedWhileCurrent: [] }
    }

    // 归档跳变：pin 已在同一次 Host 写里被摘掉，只能读上一拍记下的值。
    // BUG-690：撤销时间戳覆盖**全部** newlyArchived，不只当前会话——否则归档一个非当前置顶会话后
    // 在窗口内 Undo 永远不会恢复 pin。
    for (const id of newlyArchived) {
      pinnedBeforeArchive.set(id, previousPinned.get(id) ?? false)
      archivedAt.set(id, stamp)
    }

    for (const id of archivedWhileCurrent) {
      const workspace = workspaces.find(item => item.sessionIds.includes(id))
      const target = archiveFallbackTarget(sessions, workspace, id)
      if (target !== undefined) {
        autoSelectedFor.set(id, target)
        deps.openSession(target)
      }
    }

    for (const id of newlyUnarchived) {
      const since = archivedAt.get(id)
      const inWindow = since !== undefined && stamp - since <= RESTORE_WINDOW_MS
      const session = sessions.find(item => item.id === id)
      if (inWindow && session !== undefined) {
        if (shouldRestoreSelection({ mainEmpty: mainNow === undefined, mainNow, autoSelected: autoSelectedFor.get(id) })) {
          deps.openSession(id)
        }
        if (pinnedBeforeArchive.get(id) === true) deps.pinSession(id)
      }
      autoSelectedFor.delete(id)
      archivedAt.delete(id)
      pinnedBeforeArchive.delete(id)
    }

    // 撤销窗口外不再有恢复机会：清掉记忆，避免长期运行里按归档会话数无界增长。
    for (const [id, since] of archivedAt) {
      if (stamp - since <= RESTORE_WINDOW_MS) continue
      archivedAt.delete(id)
      autoSelectedFor.delete(id)
      pinnedBeforeArchive.delete(id)
    }

    previousArchived = archived
    previousPinned = new Map(sessions.filter(session => !session.archived).map(session => [session.id, pinned.has(session.id)]))
    mainBefore = mainNow
    return {
      newlyArchived,
      newlyUnarchived,
      mainBefore: mainNow === undefined ? undefined : mainNow,
      mainNow,
      archivedWhileCurrent,
    }
  }
  return { observe }
}
