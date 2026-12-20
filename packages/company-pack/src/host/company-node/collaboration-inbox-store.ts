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
  boundCollaborationInbox,
  EMPTY_COLLABORATION_INBOX,
  parseCollaborationInboxResult,
  type CollaborationInboxSnapshot,
} from '../../lib/company/collaboration-inbox.ts'

export type CollaborationInboxRead =
  | { readonly kind: 'ok'; readonly snapshot: CollaborationInboxSnapshot }
  | { readonly kind: 'missing' }
  | { readonly kind: 'invalid'; readonly reason: string }
  | { readonly kind: 'unsafe'; readonly reason: string }

/** Read inbox with corruption/unsafe distinction (route must fail closed on invalid state). */
export function readCollaborationInboxState(workspace: string): CollaborationInboxRead {
  if (workspace.trim() === '') return { kind: 'missing' }
  const file = join(workspace, '.dsh-company', 'collaboration-inbox.json')
  const read = readFileInsideState(workspace, file)
  if (read.kind === 'missing') return { kind: 'missing' }
  if (read.kind === 'unsafe') return { kind: 'unsafe', reason: read.reasonEn }
  const parsed = parseCollaborationInboxResult(read.text)
  return parsed.ok ? { kind: 'ok', snapshot: parsed.snapshot } : { kind: 'invalid', reason: parsed.reason }
}

export function readCollaborationInbox(workspace: string): CollaborationInboxSnapshot {
  const state = readCollaborationInboxState(workspace)
  return state.kind === 'ok' ? state.snapshot : EMPTY_COLLABORATION_INBOX
}

export function writeCollaborationInbox(workspace: string, snapshot: CollaborationInboxSnapshot): void {
  if (workspace.trim() === '') return
  writeCompanyAtomic(
    workspace,
    RUN_BUNDLE_PATHS.collaborationInbox,
    `${JSON.stringify(boundCollaborationInbox(snapshot))}\n`,
  )
}

export function updateCollaborationInbox(
  workspace: string,
  updater: (current: CollaborationInboxSnapshot) => CollaborationInboxSnapshot,
): CollaborationInboxSnapshot {
  // BUG-819：禁止将损坏/高版本/软链收件箱折叠为空快照覆写（守住 BUG-793 防重放边界）。
  const state = readCollaborationInboxState(workspace)
  if (state.kind === 'invalid' || state.kind === 'unsafe') {
    throw new Error(`collaboration inbox is ${state.kind} (${state.reason}); refusing to overwrite`)
  }
  const current = state.kind === 'ok' ? state.snapshot : EMPTY_COLLABORATION_INBOX
  const next = updater(current)
  if (next !== current) writeCollaborationInbox(workspace, next)
  return next
}


