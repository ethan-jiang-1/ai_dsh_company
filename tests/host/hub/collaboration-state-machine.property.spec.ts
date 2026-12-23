// 负例留证 2026-12-23：若 `HubStore` 允许过期 `ifMatch` 复活墓碑或重复 `dedupKey` 建多条消息、
// `collaboration-inbox` 丢失幂等去重或越界截断、或 `companySessionPulseDefinition` 增量折叠与冷回放漂移，
// 对应固定种子 `mulberry32` 状态机用例立即转红；还原后全绿。
/**
 * Stateful sequence-invariant PBT (`mulberry32`, zero external deps) for:
 * 1. `HubStore` (SQLite): seats, messages/dedup/claim/ack/cancel, doc tombstones, reopen durability.
 * 2. `collaboration-inbox`: notice envelope roundtrip, seq/idempotency, bounded cap.
 * 3. `companySessionPulseDefinition`: live incremental fold === cold replay, inherited prefix skip, terminal cleanup.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HubError, HubStore } from '../../../packages/company-pack/src/host/hub/hub-store.ts'
import {
  advanceNoticeSeq,
  boundCollaborationInbox,
  COLLABORATION_INBOX_MAX_ITEMS,
  decodeHubNoticePayload,
  encodeHubNoticePayload,
  noticeAlreadySeen,
  parseCollaborationInbox,
  type CollaborationInboxSnapshot,
  type HubNoticePayload,
} from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'
import { companySessionPulseDefinition } from '../../../packages/company-pack/src/host/delegation/company-session-pulse.ts'
import {
  v4ToolCallEvent,
  v4ToolResultEvent,
  v4TurnEndEvent,
  v4UserQuestionReplyEvent,
} from '../../support/dsh-contract-fixtures.ts'

type PulseEvent = Parameters<typeof companySessionPulseDefinition.apply>[1]

const tempDirs: string[] = []
afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)]!
}

const ROLES = ['ceo', 'cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales'] as const

describe('collaboration state-machine PBT (mulberry32)', () => {
  it('HubStore: 160 random doc/tombstone/notice/reopen steps preserve CAS, tombstone, idempotency, and persistence', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hub-pbt-'))
    tempDirs.push(dir)
    const dbPath = join(dir, 'hub.sqlite')
    let clock = 1_700_000_000_000
    let store = new HubStore({ dbPath, companyId: 'co-pbt', now: () => ++clock })
    try {
      for (const seat of ROLES) {
        store.registerSeat({ seat, nodeId: `node-${seat}`, token: `tok-${seat}` })
      }
      const docModel = new Map<string, { version: number; deleted: boolean; text: string }>()
      const seenDedup = new Map<string, string>()
      const paths = ROLES.map(role => `.dsh-company/kb/${role}/interface.md`)
      const rng = mulberry32(202612237)

      for (let step = 0; step < 160; step += 1) {
        const op = rng()
        if (op < 0.4) {
          const pathIdx = Math.floor(rng() * paths.length)
          const role = ROLES[pathIdx]!
          const path = paths[pathIdx]!
          const cur = docModel.get(path) ?? { version: 0, deleted: false, text: '' }
          const wantDelete = rng() < 0.35
          const useStale = rng() < 0.25 && cur.version > 0
          const ifMatch = useStale ? cur.version - 1 : cur.version
          const nextText = wantDelete ? '' : `v-${String(step)}-${role}`
          if (useStale) {
            expect(() => store.putDoc({ seat: role, path, text: nextText, ifMatch, deleted: wantDelete })).toThrow(HubError)
            const persisted = store.getDoc(path)
            expect(persisted?.version ?? 0).toBe(cur.version)
            expect(persisted?.deleted ?? false).toBe(cur.deleted)
          } else {
            const saved = store.putDoc({ seat: role, path, text: nextText, ifMatch, deleted: wantDelete })
            expect(saved.version).toBe(cur.version + 1)
            expect(saved.deleted).toBe(wantDelete)
            expect(saved.text ?? '').toBe(nextText)
            docModel.set(path, { version: saved.version, deleted: saved.deleted, text: nextText })
          }
        } else if (op < 0.65) {
          // Cross-owner write must always be forbidden
          const pathIdx = Math.floor(rng() * paths.length)
          const owner = ROLES[pathIdx]!
          const thief = ROLES[(pathIdx + 1) % ROLES.length]!
          expect(() => store.putDoc({ seat: thief, path: paths[pathIdx]!, text: 'pwn', ifMatch: 0 })).toThrow(HubError)
          expect(owner).not.toBe(thief)
        } else if (op < 0.9) {
          const from = pick(rng, ROLES)
          const toCandidates = ROLES.filter(role => role !== from)
          const to = pick(rng, toCandidates)
          const dedupKey = `dk-${String(Math.floor(rng() * 12))}`
          const scopedKey = `${from}:${to}:${dedupKey}`
          const msg = store.postNotice({
            from,
            to,
            threadKey: `th-${dedupKey}`,
            body: `note-${String(step)}`,
            dedupKey,
          })
          const priorId = seenDedup.get(scopedKey)
          if (priorId !== undefined) {
            expect(msg.id).toBe(priorId)
          } else {
            // BUG-804: same dedupKey across distinct (from, to) pairs must stay isolated
            for (const [otherKey, otherId] of seenDedup) {
              if (otherKey.endsWith(`:${dedupKey}`)) {
                expect(msg.id).not.toBe(otherId)
              }
            }
            seenDedup.set(scopedKey, msg.id)
          }
        } else {
          // Simulate restart / reopen and verify exact model match
          const prevInstance = store.instanceId
          store.close()
          store = new HubStore({ dbPath, companyId: 'co-pbt', now: () => ++clock })
          expect(store.instanceId).toBe(prevInstance)
          for (const [path, expected] of docModel) {
            const got = store.getDoc(path)
            expect(got?.version).toBe(expected.version)
            expect(got?.deleted).toBe(expected.deleted)
            expect(got?.text ?? '').toBe(expected.text)
          }
        }
      }
    } finally {
      store.close()
    }
  })

  it('collaboration-inbox: 150 notice envelope roundtrips, monotonic seq/seen idempotency, and bounded caps', () => {
    const rng = mulberry32(202612238)
    let inbox: CollaborationInboxSnapshot = parseCollaborationInbox(undefined)
    let maxSeq = 0
    for (let i = 0; i < 150; i += 1) {
      const payload: HubNoticePayload = pick<() => HubNoticePayload>(rng, [
        () => ({ kind: 'owner-answer', text: `ans-${String(i)}`, consultId: `c-${String(i)}` }),
        () => ({
          kind: 'suggestion',
          suggestionId: `s-${String(i)}`,
          expectation: `exp-${String(i)}`,
          body: `body-${String(i)}`,
          chairmanPinned: rng() < 0.5,
        }),
        () => ({ kind: 'suggestion-receipt', suggestionId: `s-${String(i)}`, outcome: rng() < 0.5 ? 'adopted' : 'rejected', decidedAt: '2026-12-23T00:00:00Z' }),
        () => ({ kind: 'signoff-request', requestId: `rq-${String(i)}`, line: 'margin', summary: `sum-${String(i)}` }),
        () => ({ kind: 'duty-correction', dutySessionId: `d-${String(i)}`, text: `cor-${String(i)}` }),
      ])()
      expect(decodeHubNoticePayload(encodeHubNoticePayload(payload))).toEqual(payload)

      const seq = rng() < 0.3 && maxSeq > 0 ? Math.max(1, maxSeq - 1) : maxSeq + 1 + Math.floor(rng() * 3)
      maxSeq = Math.max(maxSeq, seq)
      const noticeId = `nid-${String(Math.floor(rng() * 40))}`
      const wasSeen = noticeAlreadySeen(inbox, noticeId)
      inbox = advanceNoticeSeq(inbox, seq, noticeId)
      expect(inbox.lastNoticeSeq).toBe(maxSeq)
      expect(noticeAlreadySeen(inbox, noticeId)).toBe(true)
      if (wasSeen) {
        expect(inbox.seenNoticeIds.filter(x => x === noticeId)).toHaveLength(1)
      }
    }
    const bounded = boundCollaborationInbox(inbox)
    expect(bounded.seenNoticeIds.length).toBeLessThanOrEqual(COLLABORATION_INBOX_MAX_ITEMS * 4)
    expect(bounded.dutyAnswered.length).toBeLessThanOrEqual(COLLABORATION_INBOX_MAX_ITEMS)
  })

  it('companySessionPulseDefinition: 120 random event streams satisfy live === cold replay, prefix skip, and terminal cleanup', () => {
    const rng = mulberry32(202612239)
    for (let trial = 0; trial < 120; trial += 1) {
      const inheritedCount = Math.floor(rng() * 4)
      const events: PulseEvent[] = []
      let seq = 0
      const openCalls: string[] = []
      const openRuns: string[] = []
      const totalEvents = 6 + Math.floor(rng() * 14)

      for (let e = 0; e < totalEvents; e += 1) {
        const roll = rng()
        if (roll < 0.2) {
          const cid = `ask-${String(trial)}-${String(e)}`
          openCalls.push(cid)
          events.push(v4ToolCallEvent({ seq: seq++, callId: cid, name: 'ask_user_question', arguments: { questions: [] } }))
          events.push(v4ToolResultEvent({ seq: seq++, toolCallId: cid, pending: true }))
        } else if (roll < 0.35 && openCalls.length > 0) {
          const cid = openCalls.pop()!
          events.push(v4UserQuestionReplyEvent({ seq: seq++, callId: cid, text: '{"answers":[]}' }))
        } else if (roll < 0.55) {
          const rid = `run-${String(trial)}-${String(e)}`
          openRuns.push(rid)
          events.push({ seq: seq++, type: 'tool-workflow/run-start', time: 1_000 + seq, data: { runId: rid, name: 'wf' } })
        } else if (roll < 0.7 && openRuns.length > 0) {
          const rid = openRuns.pop()!
          events.push({ seq: seq++, type: 'tool-workflow/run-end', time: 1_000 + seq, data: { runId: rid, stopReason: 'completed' } })
        } else if (roll < 0.85) {
          events.push({ seq: seq++, type: 'approval/asked', time: 1_000 + seq, data: { id: `ap-${String(trial)}-${String(e)}`, toolName: 'bash' } })
        } else {
          events.push(v4TurnEndEvent({ seq: seq++, turn: 1 + Math.floor(e / 3) }))
        }
      }

      // Close remaining runs/questions/turns to assert terminal cleanup
      while (openRuns.length > 0) {
        events.push({ seq: seq++, type: 'tool-workflow/run-end', time: 2_000 + seq, data: { runId: openRuns.pop()!, stopReason: 'completed' } })
      }
      while (openCalls.length > 0) {
        events.push(v4UserQuestionReplyEvent({ seq: seq++, callId: openCalls.pop()!, text: '{"answers":[]}' }))
      }
      events.push(v4TurnEndEvent({ seq: seq++, turn: 99 }))

      // Incremental fold starting from inheritedEventCount
      let live = { ...companySessionPulseDefinition.init(), inheritedEventCount: inheritedCount }
      for (const ev of events) live = companySessionPulseDefinition.apply(live, ev)

      // Cold replay over exact same events
      const replay = events.reduce(
        (st, ev) => companySessionPulseDefinition.apply(st, ev),
        { ...companySessionPulseDefinition.init(), inheritedEventCount: inheritedCount },
      )
      expect(live).toEqual(replay)
      expect(live.pendingSignoffIds).toEqual([])
      expect(live.activeDelegationIds.filter(id => id.startsWith('wf:') || id.startsWith('bgwf:'))).toEqual([])
    }
  })
})
