/**
 * Hub collaboration & role interface card dispatch helpers extracted from `cultivation.ts`.
 * Zero CJK string literals: all user-facing messages come from `collaboration-copy.ts`.
 */
import { createHash } from 'node:crypto'
import { deriveRoleInterfaceCardFromRecords, renderRoleInterfaceCard } from '../../lib/company/role-interface-card.ts'
import { encodeHubNoticePayload, upsertDutyAnsweredEntry } from '../../lib/company/collaboration-inbox.ts'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import {
  collaborationInboxWarningPair,
  dutyCorrectAmbiguousPair,
  dutyCorrectFailedPair,
  dutyCorrectHubMissingPair,
  dutyCorrectMissingPair,
  dutyCorrectSentPair,
  dutyCorrectUsagePair,
  remoteSeatGatePair,
  seatTableCorruptPair,
} from '../company-node/collaboration-copy.ts'
import { readCollaborationInbox, updateCollaborationInbox } from '../company-node/collaboration-inbox-store.ts'
import { postHubNoticeDurably } from '../company-node/hub-duty.ts'
import type { CultivationHubCollaboration } from '../company-node/provider.ts'
export type { CultivationHubCollaboration }
import { redactHostPaths } from '../fs/write-failure.ts'
import { writeCompanyAtomic } from '../run-bundle/company-root.ts'
import { createCompanySeatsService } from '../workspace/company-seats.ts'
import { ROSTER, type CultivationStorage } from './cultivation-storage.ts'
import { errorMessage } from '../../lib/shared/error-message.ts'

export type CultivationDispatchText = (zh: string, en: string) => string

/** BUG-1232: inbox write-failure suffix goes through the bilingual copy table (no mixed-language receipt). */
export function collaborationInboxWarning(t: CultivationDispatchText, detail: string): string {
  const pair = collaborationInboxWarningPair(detail)
  return t(pair.zh, pair.en)
}
export type CultivationDispatchResult = { readonly kind: 'error' | 'success'; readonly text: string }

export interface CultivationDispatchContext {
  readonly root: string
  readonly recordsDir: string
  readonly hubCollaboration?: CultivationHubCollaboration | undefined
  readonly roleLabel: (role: string) => string
  readonly t: CultivationDispatchText
  readonly warn: (message: string) => void
}

/** Reject cross-seat mutations on multi-node workspaces unless `targetRole === selfSeat`. */
export function remoteSeatGateError(
  root: string,
  targetRole: string,
  roleLabel: (role: string) => string,
  t: CultivationDispatchText,
): CultivationDispatchResult | null {
  const seats = createCompanySeatsService(root)
  try {
    seats.providerFor('ceo')
  } catch {
    const pair = seatTableCorruptPair()
    return { kind: 'error', text: t(pair.zh, pair.en) }
  }
  const selfSeat = seats.self
  if (!selfSeat || targetRole === selfSeat) return null
  const pair = remoteSeatGatePair(roleLabel(targetRole), targetRole, roleLabel(selfSeat), selfSeat)
  return { kind: 'error', text: t(pair.zh, pair.en) }
}

/** Refresh a single role's public `interface.md` card without rolling back committed method changes. */
export function syncRoleInterfaceCard(
  root: string,
  recordsDir: string,
  storage: CultivationStorage,
  role: string,
): void {
  if (!isRoleId(role)) return
  try {
    const loaded = storage.loadRecords(recordsDir, true)
    if (!loaded.reachable) return
    const card = deriveRoleInterfaceCardFromRecords(role, loaded.records)
    writeCompanyAtomic(root, `${RUN_BUNDLE_PATHS.kb}/${role}/interface.md`, renderRoleInterfaceCard(card))
  } catch (error: unknown) {
    // intentional-fallback: interface card refresh must not undo an already committed method change
    console.warn(`[company-pack] role interface card refresh failed: ${String(error)}`)
  }
}

/** Upgrade/migration backfill: adopted rules that predate 2B-1 get an interface.md at host boot. */
export function backfillRoleInterfaceCards(
  warn: (message: string) => void,
  root: string,
  recordsDir: string,
  storage: CultivationStorage,
): void {
  try {
    const loaded = storage.loadRecords(recordsDir, true)
    if (!loaded.reachable) return
    for (const role of ROSTER) {
      if (!isRoleId(role)) continue
      const card = deriveRoleInterfaceCardFromRecords(role, loaded.records)
      if (card.adoptedRules === 0) continue
      writeCompanyAtomic(root, `${RUN_BUNDLE_PATHS.kb}/${role}/interface.md`, renderRoleInterfaceCard(card))
    }
  } catch (error) {
    warn(`company-pack: interface card backfill skipped: ${errorMessage(error)}`)
  }
}

/** Record decision on a remote suggestion inbox item and notify the originating seat via Hub. */
export async function emitSuggestionReceipt(
  command: CultivationDispatchContext,
  localRecordId: string,
  outcome: 'adopted' | 'rejected',
  extra: { readonly methodSlug?: string; readonly reason?: string },
): Promise<void> {
  const inbox = readCollaborationInbox(command.root)
  const item = inbox.suggestions.find(entry => entry.localRecordId === localRecordId)
  if (item === undefined) return
  const decidedAt = new Date().toISOString()
  updateCollaborationInbox(command.root, cur => ({
    ...cur,
    suggestions: cur.suggestions.map(entry => (
      entry.localRecordId === localRecordId
        ? {
          ...entry,
          status: outcome,
          decidedAt,
          ...(extra.methodSlug !== undefined ? { methodSlug: extra.methodSlug } : {}),
          ...(extra.reason !== undefined ? { reason: extra.reason } : {}),
        }
        : entry
    )),
  }))
  const hub = command.hubCollaboration
  if (!hub || item.fromSeat === hub.self) return
  try {
    await postHubNoticeDurably({
      workspace: command.root,
      hubUrl: hub.hubUrl,
      token: hub.hubToken,
      to: item.fromSeat,
      threadKey: `suggestion:${item.suggestionId}`,
      body: encodeHubNoticePayload({
        kind: 'suggestion-receipt',
        suggestionId: item.suggestionId,
        localRecordId,
        outcome,
        decidedAt,
        ...(extra.methodSlug !== undefined ? { methodSlug: extra.methodSlug } : {}),
        ...(extra.reason !== undefined ? { reason: extra.reason } : {}),
      }),
      dedupKey: `suggestion-receipt:${item.suggestionId}:${outcome}`,
      ...(hub.fetchImpl === undefined ? {} : { fetchImpl: hub.fetchImpl }),
    })
  } catch (error) {
    command.warn(`company-pack: suggestion receipt notice failed: ${String(error)}`)
  }
}

/** Send a durable duty-correction notice back to the requesting seat for a prior duty consultation. */
export async function commandDutyCorrect(
  command: CultivationDispatchContext,
  tokens: readonly string[],
  body: string,
): Promise<CultivationDispatchResult> {
  const { root, hubCollaboration: hub, roleLabel, t } = command
  const lookup = tokens[1]
  const text = body.trim()
  if (tokens.length !== 2 || !lookup || text === '') {
    const pair = dutyCorrectUsagePair()
    return { kind: 'error', text: t(pair.zh, pair.en) }
  }
  if (hub === undefined) {
    const pair = dutyCorrectHubMissingPair()
    return { kind: 'error', text: t(pair.zh, pair.en) }
  }
  const answered = readCollaborationInbox(root).dutyAnswered
  let entry = answered.find(item => item.consultId === lookup)
  if (entry === undefined) {
    const bySession = answered.filter(item => item.dutySessionId === lookup)
    if (bySession.length > 1) {
      const pair = dutyCorrectAmbiguousPair(lookup)
      return { kind: 'error', text: t(pair.zh, pair.en) }
    }
    entry = bySession[0]
  }
  if (entry === undefined) {
    const pair = dutyCorrectMissingPair(lookup)
    return { kind: 'error', text: t(pair.zh, pair.en) }
  }
  try {
    await postHubNoticeDurably({
      workspace: command.root,
      hubUrl: hub.hubUrl,
      token: hub.hubToken,
      to: entry.fromSeat,
      threadKey: entry.threadKey,
      body: encodeHubNoticePayload({
        kind: 'duty-correction',
        consultId: entry.consultId,
        dutySessionId: entry.dutySessionId,
        text,
      }),
      parentId: entry.consultId,
      dedupKey: `duty-correction:${entry.consultId}:${createHash('sha256').update(text).digest('hex').slice(0, 32)}`,
      ...(hub.fetchImpl === undefined ? {} : { fetchImpl: hub.fetchImpl }),
    })
  } catch (error) {
    const pair = dutyCorrectFailedPair(error instanceof Error ? error.message : String(error))
    return { kind: 'error', text: t(pair.zh, pair.en) }
  }
  let inboxWarning = ''
  try {
    updateCollaborationInbox(root, cur => upsertDutyAnsweredEntry(cur, {
      ...entry,
      status: 'corrected',
      correctionText: text,
      updatedAt: new Date().toISOString(),
    }))
  } catch (error) {
    const detail = redactHostPaths(error instanceof Error ? error.message : String(error))
    inboxWarning = ` ${collaborationInboxWarning(t, detail)}`
  }
  const pair = dutyCorrectSentPair(entry.dutySessionId, roleLabel(entry.fromSeat), entry.fromSeat)
  return { kind: 'success', text: `${t(pair.zh, pair.en)}${inboxWarning}` }
}
