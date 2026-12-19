/**
 * 2B-2 durable node-local collaboration inbox store (`.dsh-company/collaboration-inbox.json`).
 * Atomic writes go through `writeCompanyAtomic`; safe reads go through `readFileInsideState`.
 * Notice deduplication happens strictly here (Hub notices stay `state: 'sent'` and are never acked).
 */
import { join } from 'node:path'
import { readFileInsideState } from '../fs/safe-file.ts'
import { writeCompanyAtomic } from '../run-bundle/company-root.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import {
  EMPTY_COLLABORATION_INBOX,
  parseCollaborationInbox,
  type CollaborationInboxSnapshot,
} from '../../lib/company/collaboration-inbox.ts'

export function readCollaborationInbox(workspace: string): CollaborationInboxSnapshot {
  if (workspace.trim() === '') return EMPTY_COLLABORATION_INBOX
  const root = join(workspace, '.dsh-company')
  const file = join(root, 'collaboration-inbox.json')
  const read = readFileInsideState(root, file)
  if (read.kind !== 'text') return EMPTY_COLLABORATION_INBOX
  return parseCollaborationInbox(read.text)
}

export function writeCollaborationInbox(workspace: string, snapshot: CollaborationInboxSnapshot): void {
  if (workspace.trim() === '') return
  writeCompanyAtomic(
    workspace,
    RUN_BUNDLE_PATHS.collaborationInbox,
    `${JSON.stringify(snapshot)}\n`,
  )
}

export function updateCollaborationInbox(
  workspace: string,
  updater: (current: CollaborationInboxSnapshot) => CollaborationInboxSnapshot,
): CollaborationInboxSnapshot {
  const current = readCollaborationInbox(workspace)
  const next = updater(current)
  if (next !== current) writeCollaborationInbox(workspace, next)
  return next
}
