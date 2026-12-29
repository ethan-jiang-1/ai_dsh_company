/**
 * Pure derivation selectors for Dream Team HQ.
 *
 * Kept free of JSX, React hooks, type escapes, and CJK string literals so
 * every HQ view-model calculation is directly unit-testable.
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isDutySessionId } from '../../lib/company/duty-session.ts'
import { resolveSessionDisplayRole, resolveSessionEffectiveCwd } from '../../lib/delegation/delegation-tree.ts'
import { asOptional } from '../../lib/shared/guards.ts'
import { isRoleId, ROLE_IDS, type RoleId } from '../../lib/shared/role-copy.ts'
import type { CompanyT } from '../locales.ts'
import { workspaceLabelOf } from '../contract/cultivation-data.ts'
import { ROLE_MARK } from '../contract/RoleBadge.tsx'
import {
  deriveCompanySessionStage,
  isSubagentEntry,
  mergeSessionProjectionValues,
  resolveRootSessionId,
  sessionCwdOf,
  type ProjectionBag,
} from '../contract/workspace-text.ts'
import { roleText } from '../roles.ts'
import type { HqSessionListSnapshot, HqSessionSummaryRow } from './hq-state.ts'

export type HqRoleStatus = 'running' | 'active' | 'ready'

export interface HqRuleSummaryLike {
  readonly id: string
  readonly status: string
  readonly revokedAt?: string | undefined
  readonly targetRole: string
}

export interface HqActiveRulesSummary<T extends HqRuleSummaryLike> {
  readonly activeRulesByRole: Map<RoleId, number>
  readonly allActiveRules: T[]
  readonly openRuleProposalsCount: number
  readonly pendingByRole: Map<RoleId, number>
}

export interface HqFormalSessionEntry {
  readonly item: HqSessionSummaryRow
  readonly stage: ReturnType<typeof deriveCompanySessionStage>
}

export interface HqHistoryBoundaryLike {
  readonly candidatesCapped: number
  readonly candidatesTotal: number
  readonly asksCapped: number
  readonly failed: number
  readonly window: 'none' | 'some' | 'all'
  readonly subagentsCapped?: number | undefined
}

export function deriveActiveMainRootId(
  byId: HqSessionListSnapshot['byId'],
  byIdValues: ReadonlyArray<HqSessionSummaryRow | undefined>,
  projectionsBySession: HqSessionListSnapshot['projectionsBySession'],
  knownCultivationIds: ReadonlySet<string>,
): string | undefined {
  for (const row of byIdValues) {
    if (row === undefined) continue
    const retained: { readonly mainView?: number } | undefined = asOptional(row.retainedBy)
    if ((retained?.mainView ?? 0) <= 0) continue
    if (knownCultivationIds.has(row.id) || isDutySessionId(String(row.id))) continue
    const rootId = resolveRootSessionId(byId, row.id, projectionsBySession)
    if (rootId !== undefined) return rootId
  }
  return undefined
}

export function deriveMainViewCwd(
  byId: HqSessionListSnapshot['byId'],
  byIdValues: ReadonlyArray<HqSessionSummaryRow | undefined>,
): string | undefined {
  for (const row of byIdValues) {
    if (row === undefined) continue
    if (isDutySessionId(row.id)) continue
    const retained: { readonly mainView?: number } | undefined = asOptional(row.retainedBy)
    if ((retained?.mainView ?? 0) <= 0) continue
    const resolvedCwd = sessionCwdOf(byId, row.id)
    if (typeof resolvedCwd === 'string' && resolvedCwd !== '') return resolvedCwd
  }
  return undefined
}

export function deriveRoleStatusMap(
  byId: HqSessionListSnapshot['byId'],
  byIdValues: ReadonlyArray<HqSessionSummaryRow | undefined>,
  projectionsBySession: HqSessionListSnapshot['projectionsBySession'],
  expandedArchivedSet: ReadonlySet<string>,
  knownCultivationIds: ReadonlySet<string>,
  primaryCwd: string | undefined,
): Map<RoleId, HqRoleStatus> {
  const status = new Map<RoleId, HqRoleStatus>()
  for (const roleId of ROLE_IDS) status.set(roleId, 'ready')
  for (const item of byIdValues) {
    if (item === undefined || isDutySessionId(item.id) || expandedArchivedSet.has(item.id) || knownCultivationIds.has(item.id)) {
      continue
    }
    const isSubagent = isSubagentEntry(item.id, item, byId, projectionsBySession)
    if (isSubagent && !item.running) continue
    const effectiveCwd = isSubagent ? resolveSessionEffectiveCwd(item.id, byId) : item.cwd
    if (primaryCwd !== undefined) {
      if (isSubagent) {
        if (effectiveCwd !== primaryCwd) continue
      } else if (effectiveCwd !== undefined && effectiveCwd !== primaryCwd) {
        continue
      }
    }
    const preset = resolveSessionDisplayRole(item.id, { byId, projectionsBySession })
    if (typeof preset === 'string' && isRoleId(preset)) {
      const current = status.get(preset) ?? 'ready'
      if (item.running) status.set(preset, 'running')
      else if (!isSubagent && current === 'ready') status.set(preset, 'active')
    }
  }
  return status
}

export function deriveActiveRulesSummary<T extends HqRuleSummaryLike>(
  records: readonly T[] | undefined,
): HqActiveRulesSummary<T> {
  const activeRulesByRole = new Map<RoleId, number>()
  const pendingByRole = new Map<RoleId, number>()
  for (const r of ROLE_IDS) {
    activeRulesByRole.set(r, 0)
    pendingByRole.set(r, 0)
  }
  const allActiveRules: T[] = []
  let openRuleProposalsCount = 0
  for (const rec of records ?? []) {
    if (rec.status === 'adopted' && rec.revokedAt === undefined) {
      allActiveRules.push(rec)
      if (isRoleId(rec.targetRole)) {
        activeRulesByRole.set(rec.targetRole, (activeRulesByRole.get(rec.targetRole) ?? 0) + 1)
      }
    } else if (rec.status === 'open') {
      openRuleProposalsCount += 1
      if (isRoleId(rec.targetRole)) {
        pendingByRole.set(rec.targetRole, (pendingByRole.get(rec.targetRole) ?? 0) + 1)
      }
    }
  }
  return { activeRulesByRole, allActiveRules, openRuleProposalsCount, pendingByRole }
}

export function deriveFormalSessionEntries(
  sessionList: readonly HqSessionSummaryRow[],
  projectionsBySession: Readonly<Record<string, { readonly values?: ProjectionBag } | undefined>> | undefined,
): {
  readonly entries: HqFormalSessionEntry[]
  readonly hiddenCasual: number
  readonly casualEntries: HqFormalSessionEntry[]
} {
  const entries: HqFormalSessionEntry[] = []
  const casualEntries: HqFormalSessionEntry[] = []
  let hiddenCasual = 0
  for (const item of sessionList) {
    if (item.blank === true) continue
    const liveValues = projectionsBySession?.[item.id]?.values
    const summaryValues = item.projectionValues
    const values = mergeSessionProjectionValues(liveValues, summaryValues)
    const stage = deriveCompanySessionStage(values)
    if (stage !== 'normal' || item.running === true) {
      entries.push({ item, stage })
    } else {
      hiddenCasual += 1
      casualEntries.push({ item, stage })
    }
  }
  return { entries, hiddenCasual, casualEntries }
}

export function deriveSessionRowDisplayLabel(
  item: HqSessionSummaryRow,
  projectionsBySession: Readonly<Record<string, { readonly values?: ProjectionBag } | undefined>> | undefined,
  t: CompanyT,
): { readonly rolePreset: RoleId | null; readonly displayLabel: string } {
  const presetRaw = projectionsBySession?.[item.id]?.values?.agentPreset ?? item.projectionValues?.agentPreset
  const rolePreset = typeof presetRaw === 'string' && Object.hasOwn(ROLE_MARK, presetRaw) ? presetRaw as RoleId : null
  const wsLabel = workspaceLabelOf(item.cwd)
  const isPlaceholderDisplay = (candidate: string | undefined): boolean =>
    candidate === undefined
    || candidate === ''
    || candidate === String(item.id)
    || (wsLabel !== null && candidate === wsLabel)
  const storedTitle = typeof item.title === 'string' ? item.title.trim() : undefined
  const displayFallback = typeof item.displayTitle === 'string' ? item.displayTitle.trim() : undefined
  const durableTitle = storedTitle !== undefined && storedTitle !== ''
    ? storedTitle
    : (!isPlaceholderDisplay(displayFallback) ? displayFallback : undefined)
  const roleShort = rolePreset === null ? null : roleText(rolePreset, 'short', t, rolePreset)
  const displayLabel = durableTitle !== undefined
    ? durableTitle
    : (roleShort !== null ? t('hq.sessionUnnamedRole', { role: roleShort }) : t('hq.sessionUnnamed'))
  return { rolePreset, displayLabel }
}

export function deriveHqPendingBounded(
  boundary: HqHistoryBoundaryLike,
  effectiveHistoryLoading: boolean,
  historyWorkspaceUnknown: boolean,
): boolean {
  return (boundary.candidatesCapped > 0 && boundary.candidatesTotal > 0)
    || boundary.asksCapped > 0
    || boundary.failed > 0
    || boundary.window === 'some'
    || (boundary.subagentsCapped ?? 0) > 0
    || effectiveHistoryLoading
    || historyWorkspaceUnknown
}

export function derivePrimaryWorkspaceId(
  primarySession: { readonly id: SessionId } | undefined,
  workspaceItems: ReadonlyArray<{ readonly workspaceId?: unknown; readonly sessionIds?: readonly unknown[] | undefined }>,
): string | undefined {
  if (primarySession === undefined) return undefined
  const id = primarySession.id
  const hit = workspaceItems.find(item => item.sessionIds?.some(sid => String(sid) === id))
  return typeof hit?.workspaceId === 'string' ? hit.workspaceId : undefined
}
