import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { isEmbeddedWorkshopSession } from './workshop-sessions.ts'
import { readPresetFromSnapshot, type RoleBadgeSourceFace } from './RoleBadge.tsx'

export type TeamSessionSnapshotFace = RoleBadgeSourceFace & {
  readonly byId?: Readonly<Record<string, { readonly parentId?: string } | undefined>>
}

/** Whether a session belongs to the active company, following parent lineage to the preset owner. */
export function resolveIsCompanySession(snapshot: TeamSessionSnapshotFace, sessionId: SessionId | undefined): boolean {
  if (sessionId === undefined) return true
  const visited = new Set<string>()
  let cur: string | undefined = sessionId
  while (cur !== undefined && cur !== '' && !visited.has(cur)) {
    visited.add(cur)
    if (isEmbeddedWorkshopSession(cur as SessionId)) return false
    const preset = readPresetFromSnapshot(snapshot, cur as SessionId)
    if (preset !== null) return isRoleId(preset)
    cur = snapshot.byId?.[cur]?.parentId
  }
  return false
}
