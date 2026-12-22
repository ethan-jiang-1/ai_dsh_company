/**
 * 委派树：把客户端 sessions store 的 `byId` + `subagentCatalog` 折成只读树。
 *
 * 为什么不在 UI 里直接拼 parentId：`byId` 的 parentId 只说明“谁生的”，不说明展示顺序/深度/
 * 未注册的直接子代；`subagentCatalog` 是父会话的直接 child 投影，两者合起来才是完整树。
 *
 * 边界（诚实记账）：
 * - 客户端默认拿不到 durable 终态；host `companyDelegationTerminal` 投影（turn/end reason）
 *   提供时用它；没有时由 subagentTiming 的 completed bool 兜底；都没有才 `unavailable`，不伪造。
 * - 没有 `byId` 的 child（catalog 先到/已回收）标 `missing`，仍出现在树里，不静默丢。
 * - 纯函数，不读盘、不依赖 React；unit test 直接喂快照。
 */

import { normalizeSeatRoleId } from '../presence/session-events.ts'
import { isRoleId } from '../shared/role-copy.ts'
import { shortSessionId } from '../shared/text.ts'

/** 委派投影袋的结构型切片（避免宽泛 Record<string, unknown>，兼容 DSH 0.2.2 `TeamProjection` 与单测夹具）。 */
export interface DelegationProjectionValuesLike {
  readonly agentPreset?: unknown
  readonly subagentCatalog?: unknown
  readonly subagentTiming?: unknown
  readonly companyDelegationTerminal?: unknown
  readonly agentTeam?: unknown
}

/** `byId` 里本模块用到的 session 摘要（结构型，兼容 DSH 0.2.2 `SessionSummary` 与单测精简夹具）。 */
export interface DelegationSessionSummaryLike {
  readonly parentId?: string | undefined
  readonly parentSessionId?: string | undefined
  readonly origin?: string | undefined
  readonly cwd?: string | undefined
  readonly running?: boolean | undefined
  readonly displayTitle?: string | undefined
  readonly projectionValues?: DelegationProjectionValuesLike | undefined
}

/** 父会话 `subagentCatalog` v3 投影里的一个直接 child。 */
export interface DelegationCatalogEntryLike {
  readonly id: string
  /** DSH 0.2.2 `subagent/catalog` v3 唯一兄弟短名（如 `vp-eng-q3`、`agent-1`）。 */
  readonly name?: string | undefined
  readonly label?: string | undefined
  readonly mode?: string | undefined
  readonly createdAt?: number | undefined
}

/** 本模块需要的 sessions store 切片（兼容 `Record<SessionId, SessionSummary>` 与 `Record<string, ...>`）。 */
export interface DelegationSessionStoreLike {
  readonly byId?: Readonly<Record<string, DelegationSessionSummaryLike | undefined>> | undefined
  readonly projectionsBySession?:
    | Readonly<Record<string, { readonly values?: DelegationProjectionValuesLike | undefined } | undefined>>
    | undefined
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value)
}

function readCatalogEntries(projections: DelegationProjectionValuesLike | undefined): readonly DelegationCatalogEntryLike[] {
  const raw = projections?.subagentCatalog
  if (!isUnknownArray(raw)) return []
  return raw.filter((item): item is DelegationCatalogEntryLike =>
    typeof item === 'object' && item !== null && typeof (item as { readonly id?: unknown }).id === 'string')
}

function readAgentTeamMembers(
  projections: DelegationProjectionValuesLike | undefined,
): ReadonlyArray<{ readonly id?: unknown; readonly agentId?: unknown; readonly name?: unknown }> {
  const team = projections?.agentTeam
  if (typeof team !== 'object' || team === null) return []
  const members = (team as { readonly members?: unknown }).members
  if (!isUnknownArray(members)) return []
  return members.filter((member): member is { readonly id?: unknown; readonly agentId?: unknown; readonly name?: unknown } =>
    typeof member === 'object' && member !== null)
}

function teamMemberId(member: { readonly id?: unknown; readonly agentId?: unknown }): string | undefined {
  if (typeof member.id === 'string' && member.id !== '') return member.id
  if (typeof member.agentId === 'string' && member.agentId !== '') return member.agentId
  return undefined
}

function readSubagentTiming(
  projections: DelegationProjectionValuesLike | undefined,
): { readonly lastTurnCompleted?: unknown } | undefined {
  const timing = projections?.subagentTiming
  return typeof timing === 'object' && timing !== null ? timing : undefined
}

function readTerminalLastTurnEnd(projections: DelegationProjectionValuesLike | undefined): string | undefined {
  const terminal = projections?.companyDelegationTerminal
  if (typeof terminal !== 'object' || terminal === null) return undefined
  const lastTurnEnd = (terminal as { readonly lastTurnEnd?: unknown }).lastTurnEnd
  return typeof lastTurnEnd === 'string' ? lastTurnEnd : undefined
}

function readAgentPreset(projections: DelegationProjectionValuesLike | undefined): string | null {
  const preset = projections?.agentPreset
  return typeof preset === 'string' ? preset : null
}

/** 一个只读节点。`terminal` 优先来自 host 投影；缺时 unavailable，不当作“已完成”。 */
export interface DelegationNode {
  readonly id: string
  readonly parentId: string | null
  readonly depth: number
  readonly label: string
  readonly preset: string | null
  readonly mode: string | null
  readonly status: 'running' | 'inactive' | 'unknown'
  readonly terminal: 'completed' | 'failed' | 'interrupted' | 'aborted' | 'max-tokens' | 'refusal' | 'lost' | 'unavailable'
  readonly missing: boolean
  readonly children: readonly DelegationNode[]
}

export interface DelegationTree {
  readonly root: DelegationNode | null
  readonly nodes: readonly DelegationNode[]
  readonly maxDepth: number
}

const AUTO_AGENT_NAME_RE = /^agent-\d+$/i

/**
 * 身份展示标题优先级（兼容 0.2.2 `subagentCatalog` v3 与历史 0.2.1 `agentTeam.members`）：
 * 1) 历史 `agentTeam.members` 成员名（BUG-555）；
 * 2) 0.2.2 `subagentCatalog` v3 显式命名 `name`（排除引擎缺省兜底 `agent-1`）；
 * 3) 当 `name` 为自动生成的 `agent-1` 且子会话具备真实高管 `agentPreset` 时，用真实高管 preset 避免泄漏 `agent-1`；
 * 4) `catalog.label` → `displayTitle` → 自动 `name` → id 前 8 位。
 */
const labelOf = (
  id: string,
  summary: DelegationSessionSummaryLike | undefined,
  entry: DelegationCatalogEntryLike | undefined,
  memberName: string | undefined,
  inheritedPreset: string | null,
): string => {
  if (memberName !== undefined && memberName !== '') return memberName
  const catalogName = entry?.name?.trim()
  const isAutoName = catalogName !== undefined && AUTO_AGENT_NAME_RE.test(catalogName)
  if (catalogName !== undefined && catalogName !== '' && !isAutoName) return catalogName
  if (isAutoName && inheritedPreset !== null && isRoleId(inheritedPreset)) return inheritedPreset
  const catalog = entry?.label?.trim()
  if (catalog !== undefined && catalog !== '') return catalog
  const display = summary?.displayTitle?.trim()
  if (display !== undefined && display !== '') return display
  if (catalogName !== undefined && catalogName !== '') return catalogName
  return shortSessionId(id)
}

const normalizeIdentity = (value: string): string => value.trim().toLowerCase().replace(/[_-]/g, '')

/**
 * DAG 归属名是否指向 Lead/CEO 自身（`ownerName: 'lead'` 或角色 preset），
 * 用于阻止 `inspectAssignee` 落到任意 depth>0 子节点（BUG-555）。
 * @param ownerLabel - DAG 任务行的 ownerName。
 * @param root - 委派树根节点。
 * @returns true = 应视为 Lead 而不是成员。
 */
export function isLeadDelegationOwner(ownerLabel: string, root: DelegationNode | null): boolean {
  const norm = normalizeIdentity(ownerLabel)
  if (norm === '' ) return false
  if (norm === 'lead' || norm === 'ceo') return true
  if (root === null) return false
  return norm === normalizeIdentity(root.preset ?? '') || norm === normalizeIdentity(root.label)
}

/**
 * 从 root session 折整棵委派树。
 * @param store - `{ byId }` 快照（可只给当前 root + 后代）。
 * @param rootSessionId - 树的根（通常是 Lead 会话）。
 * @returns 根节点、扁平节点与最大深度；root 不在快照里时 root=null。
 */
export function buildDelegationTree(store: DelegationSessionStoreLike, rootSessionId: string): DelegationTree {
  const byId = store.byId ?? {}
  const projectionsBySession = store.projectionsBySession
  const seen = new Set<string>()

  const projectionsOf = (id: string, summary: DelegationSessionSummaryLike | undefined): DelegationProjectionValuesLike | undefined => {
    const cold = summary?.projectionValues
    const live = projectionsBySession?.[id]?.values
    if (live === undefined) return cold
    if (cold === undefined) return live
    // BUG-598：仅用 live 中 !== undefined 的键覆盖 cold，防止显式 undefined 抹掉冷投影；
    // 且当 DSH 0.2.2 live agentTeam 不含 members 时保留 cold.agentTeam.members 历史成员名册。
    const merged: {
      agentPreset?: unknown
      subagentCatalog?: unknown
      subagentTiming?: unknown
      companyDelegationTerminal?: unknown
      agentTeam?: unknown
    } = {
      agentPreset: live.agentPreset !== undefined ? live.agentPreset : cold.agentPreset,
      subagentCatalog: live.subagentCatalog !== undefined ? live.subagentCatalog : cold.subagentCatalog,
      subagentTiming: live.subagentTiming !== undefined ? live.subagentTiming : cold.subagentTiming,
      companyDelegationTerminal: live.companyDelegationTerminal !== undefined
        ? live.companyDelegationTerminal
        : cold.companyDelegationTerminal,
      agentTeam: live.agentTeam !== undefined ? live.agentTeam : cold.agentTeam,
    }
    return merged
  }

  const visit = (
    id: string,
    parentId: string | null,
    depth: number,
    entry?: DelegationCatalogEntryLike,
    memberName?: string,
  ): DelegationNode => {
    seen.add(id)
    const summary = byId[id]
    const liveProjections = projectionsBySession?.[id]?.values
    const coldProjections = summary?.projectionValues
    const projections = projectionsOf(id, summary)
    const catalog = readCatalogEntries(projections)
    const childEntries = new Map<string, DelegationCatalogEntryLike>()
    for (const child of catalog) childEntries.set(child.id, child)
    // byId 里 parentId / parentSessionId 指向本节点的 child 也要进树（catalog 可能迟到/缺条目），
    // 但仅限真实子代理（origin === 'subagent'），排除 DSH 0.2.2 普通会话历史分叉（BUG-621 / BUG-984）。
    for (const [candidateId, candidate] of Object.entries(byId)) {
      const candidateParent = candidate?.parentId ?? (candidate as { readonly parentSessionId?: string } | undefined)?.parentSessionId
      if (candidate !== undefined && candidate.origin === 'subagent' && candidateParent === id && !childEntries.has(candidateId)) {
        childEntries.set(candidateId, { id: candidateId })
      }
    }
    // 本节点的名册只描述它的直接 child；先收 cold 再用 live 覆盖，防止 0.2.2 无 members 的 live agentTeam 冲掉历史名册。
    const memberNames = new Map<string, string>()
    for (const member of [...readAgentTeamMembers(coldProjections), ...readAgentTeamMembers(liveProjections)]) {
      const mid = teamMemberId(member)
      if (mid !== undefined && typeof member.name === 'string' && member.name !== '') {
        memberNames.set(mid, member.name)
      }
    }
    const timing = readSubagentTiming(projections)
    const terminalKind = readTerminalLastTurnEnd(projections)
    const terminal = terminalKind === 'completed'
      ? 'completed'
      : terminalKind === 'error'
        ? 'failed'
        : terminalKind === 'cancelled'
          ? 'aborted'
          : terminalKind === 'interrupted' || terminalKind === 'aborted'
            || terminalKind === 'max-tokens' || terminalKind === 'refusal' || terminalKind === 'lost'
            ? terminalKind
            : timing?.lastTurnCompleted === true ? 'completed' : timing?.lastTurnCompleted === false ? 'failed' : 'unavailable'
    // BUG-1039：遍历排序后候选时即时检查 seen，避免先 .filter() 放行同一 DAG 节点导致重复挂接。
    const sortedChildren = [...childEntries.values()]
      .sort((left, right) => (left.createdAt ?? 0) - (right.createdAt ?? 0) || left.id.localeCompare(right.id))
    const children: DelegationNode[] = []
    for (const child of sortedChildren) {
      if (seen.has(child.id)) continue
      children.push(visit(child.id, id, depth + 1, child, memberNames.get(child.id)))
    }
    const inheritedPreset = readAgentPreset(projections)
    const memberPreset = memberName !== undefined && isRoleId(memberName) ? memberName : null
    const catalogName = entry?.name?.trim()
    const catalogRolePreset = catalogName !== undefined && catalogName !== '' && !AUTO_AGENT_NAME_RE.test(catalogName)
      ? (normalizeSeatRoleId(catalogName) ?? null)
      : null
    const catalogLabel = entry?.label?.trim()
    const catalogLabelPreset = catalogLabel !== undefined && catalogLabel !== ''
      ? (normalizeSeatRoleId(catalogLabel) ?? null)
      : null
    // 0.2.2 无 agentTeam.members 时，depth>0 子会话常继承 Lead 的 agentPreset='ceo'；
    // 若 subagentCatalog 的 name/label 已指向具体职能角色，优先于继承预设（BUG-584）。
    const resolvedPreset = depth > 0
      ? (memberPreset ?? catalogRolePreset ?? catalogLabelPreset ?? (inheritedPreset !== null && inheritedPreset !== '' ? inheritedPreset : null))
      : (memberPreset ?? (inheritedPreset !== null && inheritedPreset !== '' ? inheritedPreset : catalogRolePreset))
    const node: DelegationNode = {
      id,
      parentId,
      depth,
      label: labelOf(id, summary, entry, memberName, resolvedPreset),
      preset: resolvedPreset,
      mode: entry?.mode ?? summary?.origin ?? null,
      status: summary === undefined ? 'unknown' : summary.running === true ? 'running' : 'inactive',
      terminal,
      missing: summary === undefined,
      children,
    }
    return node
  }

  if (byId[rootSessionId] === undefined) return { root: null, nodes: [], maxDepth: 0 }
  const root = visit(rootSessionId, null, 0)
  // flat 是后序；排序成稳定先序，方便列表/图渲染与测试。
  const ordered: DelegationNode[] = []
  const walk = (node: DelegationNode): void => {
    ordered.push(node)
    for (const child of node.children) walk(child)
  }
  walk(root)
  return { root, nodes: ordered, maxDepth: ordered.reduce((max, node) => Math.max(max, node.depth), 0) }
}

/**
 * 统一解析任意会话的展示/归属角色预设（BUG-600 单一事实源）：
 * - 对子代理会话（`origin === 'subagent'` 或存在 `parentId`），优先取父会话 `agentTeam.members` 或
 *   `subagentCatalog` 中的真实职能角色，避免被 DSH 0.2.2 继承自 Lead 的 `agentPreset: 'ceo'` 污染；
 * - 对普通根会话，合并实时 `projectionsBySession` 与冷 `byId.projectionValues` 读取 `agentPreset`。
 */
export function resolveSessionDisplayRole(
  sessionId: string,
  store: DelegationSessionStoreLike,
): string | undefined {
  const byId = store.byId
  const projections = store.projectionsBySession
  const entry = byId?.[sessionId]
  const rawParentId = typeof entry?.parentId === 'string' && entry.parentId !== ''
    ? entry.parentId
    : typeof entry?.parentSessionId === 'string' && entry.parentSessionId !== ''
      ? entry.parentSessionId
      : undefined
  const isSubagent = entry?.origin === 'subagent' || rawParentId !== undefined

  const rawLivePreset = projections?.[sessionId]?.values?.agentPreset
  const rawColdPreset = entry?.projectionValues?.agentPreset
  const inheritedPreset = typeof rawLivePreset === 'string' && rawLivePreset !== ''
    ? rawLivePreset
    : typeof rawColdPreset === 'string' && rawColdPreset !== ''
      ? rawColdPreset
      : undefined

  if (!isSubagent || rawParentId === undefined) {
    return inheritedPreset
  }

  const parentLive = projections?.[rawParentId]?.values
  const parentCold = byId?.[rawParentId]?.projectionValues

  // 1. 历史 agentTeam.members 名册角色
  const parentTeamMembers = [
    ...readAgentTeamMembers(parentLive),
    ...readAgentTeamMembers(parentCold),
  ]
  const rawMemberName = parentTeamMembers.find(m => teamMemberId(m) === sessionId)?.name
  if (typeof rawMemberName === 'string' && rawMemberName.trim() !== '') {
    const normMember = normalizeSeatRoleId(rawMemberName) ?? (isRoleId(rawMemberName) ? rawMemberName : undefined)
    if (normMember !== undefined) return normMember
  }

  // 2. DSH 0.2.2 subagentCatalog v3 角色（name 优先于 label，排除 auto agent-N）
  const liveCatalog = readCatalogEntries(parentLive)
  const parentCatalog = liveCatalog.length > 0 ? liveCatalog : readCatalogEntries(parentCold)
  const catEntry = parentCatalog.find(e => e.id === sessionId)
  if (catEntry !== undefined) {
    const catName = typeof catEntry.name === 'string' ? catEntry.name.trim() : ''
    if (catName !== '' && !AUTO_AGENT_NAME_RE.test(catName)) {
      const fromName = normalizeSeatRoleId(catName)
      if (fromName !== undefined) return fromName
    }
    const catLabel = typeof catEntry.label === 'string' ? catEntry.label.trim() : ''
    if (catLabel !== '') {
      const fromLabel = normalizeSeatRoleId(catLabel)
      if (fromLabel !== undefined) return fromLabel
    }
  }

  return inheritedPreset
}

/**
 * 沿 `parentId` 链解析会话（含 `cwd === undefined` 的子代理）所属有效工作区目录（BUG-600）。
 * 带防环集合，避免损坏数据导致死循环。
 */
export function resolveSessionEffectiveCwd(
  sessionId: string,
  byId: Readonly<Record<string, DelegationSessionSummaryLike | undefined>> | undefined,
): string | undefined {
  if (byId === undefined) return undefined
  const visited = new Set<string>()
  let current: string | undefined = sessionId
  while (current !== undefined && !visited.has(current)) {
    visited.add(current)
    const entry: DelegationSessionSummaryLike | undefined = byId[current]
    if (entry === undefined) return undefined
    if (typeof entry.cwd === 'string' && entry.cwd !== '') return entry.cwd
    current = typeof entry.parentId === 'string' && entry.parentId !== ''
      ? entry.parentId
      : typeof entry.parentSessionId === 'string' && entry.parentSessionId !== ''
        ? entry.parentSessionId
        : undefined
  }
  return undefined
}
