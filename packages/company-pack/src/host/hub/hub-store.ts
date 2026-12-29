/**
 * S2 Hub durable state (node:sqlite): seats, messages, docs.
 * The store is synchronous and transport-free; HTTP/auth wrappers live in hub-server.ts.
 */
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { readHostLocalText, writeHostAtomic } from '../fs/safe-file.ts'
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite'
import { sharedDocOwner } from '../../lib/company/shared-doc-paths.ts'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { isRecord } from '../../lib/shared/guards.ts'

const seqWatermarkSchema = z.object({
  instanceId: z.string().optional(),
  maxSeq: z.number().int().refine(Number.isSafeInteger).optional(),
})

const seatRegistrationSchema = z.object({
  seat: z.string().min(1),
  nodeId: z.string().min(1),
  token: z.string().min(1),
  endpoint: z.string().optional(),
  seatEpoch: z.number().int().positive().refine(Number.isSafeInteger).optional(),
})

export type HubErrorCode = 'invalid' | 'not-found' | 'forbidden' | 'conflict' | 'state'

export class HubError extends Error {
  readonly code: HubErrorCode
  readonly details?: HubErrorDetails

  constructor(code: HubErrorCode, message: string, details?: HubErrorDetails) {
    super(message)
    this.name = 'HubError'
    this.code = code
    if (details !== undefined) this.details = details
  }
}

export type HubMessageKind = 'consult' | 'result' | 'cancel' | 'notice' | 'question' | 'answer'
export type HubMessageState = 'pending' | 'claimed' | 'done' | 'failed' | 'canceled' | 'acked' | 'sent'
export type HubErrorDetails = { readonly [key: string]: string | number | boolean | null }

export interface HubSeatRecord {
  readonly seat: string
  readonly nodeId: string
  readonly endpoint: string
  readonly seatEpoch: number
  readonly updatedAt: number
  readonly lastSeen?: number
}

export interface HubSeatAuth {
  readonly seat: string
  readonly nodeId: string
  readonly seatEpoch: number
}

export interface HubMessageResult {
  readonly id: string
  readonly ok: boolean
  readonly text?: string
  readonly diagnostic?: string
}

export interface HubMessageView {
  readonly id: string
  readonly seq: number
  readonly fromSeat: string
  readonly toSeat: string
  readonly threadKey: string
  readonly kind: HubMessageKind
  readonly state: HubMessageState
  readonly body: string
  /** Present on HTTP inbox responses; lets clients detect a replaced Hub DB. */
  readonly hubInstanceId?: string
  readonly attempt?: number
  readonly promptHash?: string
  readonly parentId?: string
  readonly createdAt: number
  readonly updatedAt: number
  readonly ackedAt?: number
  readonly result?: HubMessageResult
}

export interface HubDocRecord {
  readonly path: string
  readonly ownerSeat: string
  readonly sha256: string
  readonly version: number
  readonly updatedAt: number
  readonly deleted: boolean
  readonly scope: string
  readonly text?: string
}

export interface HubPulseSeat {
  readonly seat: string
  readonly consults: number
  readonly pending: number
}

export interface HubPulse {
  readonly seats: readonly HubPulseSeat[]
  readonly finalDocs: number
}

export interface HubStoreOptions {
  readonly dbPath: string
  readonly companyId: string
  readonly now?: () => number
}

export interface SeatRegistration {
  readonly seat: string
  readonly nodeId: string
  readonly token: string
  readonly endpoint?: string
  readonly seatEpoch?: number
}

export interface ClaimOrSubscribeInput {
  readonly from: string
  readonly to: string
  readonly threadKey: string
  readonly prompt: string
}

export interface PostNoticeInput {
  readonly from: string
  readonly to: string
  readonly threadKey: string
  readonly body: string
  readonly parentId?: string
  readonly dedupKey?: string
}

export interface ListMessagesInput {
  readonly seat: string
  readonly since?: number
  readonly kind?: HubMessageKind
  readonly state?: HubMessageState
}

export interface PutDocInput {
  readonly seat: string
  readonly path: string
  readonly text: string
  readonly ifMatch: number
  readonly deleted?: boolean
}

type Row = { readonly [key: string]: SQLOutputValue }

export const HUB_CONSULT_LEASE_MS = 10 * 60 * 1000
const LEASE_MS = HUB_CONSULT_LEASE_MS

export class HubStore {
  private readonly db: DatabaseSync
  private readonly companyId: string
  private readonly now: () => number
  /** Stable per Hub database; a reset/replaced DB gets a new value. */
  instanceId: string
  /** BUG-871：DB 文件旁的 seq 水位（不随单库备份恢复），用来识别「旧库回拷」并换纪元。 */
  private readonly seqWatermarkPath: string | undefined
  private seqWatermark = 0

  constructor(options: HubStoreOptions) {
    this.companyId = options.companyId
    this.now = options.now ?? Date.now
    this.db = new DatabaseSync(options.dbPath)
    this.db.exec('PRAGMA busy_timeout = 5000')
    this.db.exec('PRAGMA synchronous = FULL')
    this.db.exec('PRAGMA journal_mode = WAL')
    this.db.exec(SCHEMA)
    this.ensurePulseOptInColumn()
    this.db.prepare('INSERT OR IGNORE INTO hub_meta (key, value) VALUES (?, ?)').run('instanceId', randomUUID())
    const instanceRow = this.db.prepare('SELECT value FROM hub_meta WHERE key = ?').get('instanceId')
    this.instanceId = instanceRow === undefined ? '' : String(instanceRow.value)
    this.seqWatermarkPath = options.dbPath === ':memory:' ? undefined : `${options.dbPath}.seq-watermark.json`
    this.reconcileSeqWatermark()
  }

  /** Highest message seq currently in this DB. */
  private maxSeq(): number {
    const row = this.db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM messages').get() as Row
    return Number(row.m)
  }

  /**
   * BUG-871：备份恢复会把 `sqlite_sequence` 与 `hub_meta.instanceId` 一起带回旧值——活体 worker 的 cursor
   * 与收件箱 `lastNoticeSeq` 不会归零，新消息被永久跳过。DB 文件旁留一个不随单库备份恢复的 seq 水位：
   * 库内 max(seq) 低于水位 = 旧库回拷 → 换新的 instanceId（下游 epoch-change 逻辑自然归零 cursor 与水位）。
   */
  private reconcileSeqWatermark(): void {
    const path = this.seqWatermarkPath
    if (path === undefined) return
    let recorded: number | undefined
    let recordedId: unknown
    try {
      const parsed: unknown = JSON.parse(readHostLocalText(path) ?? '')
      const watermark = seqWatermarkSchema.safeParse(parsed)
      if (watermark.success) {
        recordedId = watermark.data.instanceId
        if (watermark.data.maxSeq !== undefined) recorded = watermark.data.maxSeq
      }
    } catch (error: unknown) {
      // intentional-fallback: no watermark yet (first run / corrupt watermark) — seed from the DB below.
      const code: unknown = typeof error === 'object' && error !== null ? Reflect.get(error, 'code') : undefined
      if (code !== 'ENOENT' && !(error instanceof SyntaxError)) {
        console.warn(`[company-pack] hub-store watermark read failed: ${String(error)}`)
      }
    }
    const dbMax = this.maxSeq()
    if (recorded !== undefined && recordedId === this.instanceId && dbMax < recorded) {
      const fresh = randomUUID()
      this.db.prepare('UPDATE hub_meta SET value = ? WHERE key = ?').run(fresh, 'instanceId')
      this.instanceId = fresh
      this.seqWatermark = dbMax
      this.writeSeqWatermark()
      return
    }
    // BUG-1014: never inherit maxSeq from a stale watermark belonging to a different instanceId.
    this.seqWatermark = recorded !== undefined && recordedId === this.instanceId
      ? Math.max(dbMax, recorded)
      : dbMax
    this.writeSeqWatermark()
  }

  private writeSeqWatermark(): void {
    if (this.seqWatermarkPath === undefined) return
    try {
      writeHostAtomic(this.seqWatermarkPath, `${JSON.stringify({ instanceId: this.instanceId, maxSeq: this.seqWatermark })}\n`)
    } catch (error: unknown) {
      // Best-effort watermark write: DB correctness does not depend on it, so tolerate expected FS errors without aborting commits.
      const code = isRecord(error) && typeof error.code === 'string' ? error.code : ''
      if (code === 'ENOENT' || code === 'EACCES' || code === 'EPERM' || code === 'EROFS' || code === 'ENOSPC' || code === 'EXDEV') return
      throw error
    }
  }

  private ensurePulseOptInColumn(): void {
    const columns = this.db.prepare('PRAGMA table_info(seats)').all() as Row[]
    if (!columns.some(col => String(col.name) === 'pulse_opt_in')) {
      this.db.exec('ALTER TABLE seats ADD COLUMN pulse_opt_in INTEGER')
    }
  }

  setPulseOptIn(seat: string, enabled: boolean): void {
    if (!isRoleId(seat)) throw new HubError('invalid', `unknown company role: ${seat}`)
    const info = this.db.prepare('UPDATE seats SET pulse_opt_in = ? WHERE company_id = ? AND seat = ?')
      .run(enabled ? 1 : 0, this.companyId, seat)
    if (info.changes === 0) throw new HubError('not-found', `seat is not registered: ${seat}`)
  }

  effectivePulseSeats(defaultSeats: ReadonlySet<string>): Set<string> {
    const active = new Set<string>(defaultSeats)
    const rows = this.db.prepare(
      'SELECT seat, pulse_opt_in FROM seats WHERE company_id = ? AND pulse_opt_in IS NOT NULL',
    ).all(this.companyId) as Row[]
    for (const row of rows) {
      const seat = String(row.seat)
      if (Number(row.pulse_opt_in) === 1) active.add(seat)
      else active.delete(seat)
    }
    return active
  }

  close(): void {
    this.db.close()
  }

  registerSeat(input: SeatRegistration): HubSeatRecord {
    const validated = seatRegistrationSchema.safeParse(input)
    if (!validated.success) {
      if (input.seat === '' || input.nodeId === '' || input.token === '') {
        throw new HubError('invalid', 'seat, nodeId and token are required')
      }
      throw new HubError('invalid', 'seatEpoch must be a positive integer')
    }
    if (!isRoleId(input.seat)) throw new HubError('invalid', `unknown company role: ${input.seat}`)
    const existing = this.db.prepare(
      'SELECT seat_epoch, endpoint, last_seen FROM seats WHERE company_id = ? AND seat = ?',
    ).get(this.companyId, input.seat)
    const existingEpoch = existing === undefined ? 0 : Number(existing.seat_epoch)
    if (input.seatEpoch !== undefined && input.seatEpoch < existingEpoch) {
      throw new HubError('invalid', 'seatEpoch must not regress')
    }
    const seatEpoch = input.seatEpoch ?? (existing === undefined ? 1 : existingEpoch + 1)
    if (!Number.isSafeInteger(seatEpoch) || seatEpoch < 1) throw new HubError('invalid', 'seatEpoch must be a positive integer')
    const endpoint = input.endpoint ?? (existing === undefined ? '' : String(existing.endpoint))
    const now = this.now()
    const tokenHash = sha256(input.token)
    this.db.prepare(`
      INSERT INTO seats (company_id, seat, node_id, endpoint, token_hash, seat_epoch, updated_at, last_seen)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(company_id, seat) DO UPDATE SET
        node_id = excluded.node_id,
        endpoint = excluded.endpoint,
        token_hash = excluded.token_hash,
        seat_epoch = excluded.seat_epoch,
        updated_at = excluded.updated_at,
        last_seen = excluded.last_seen
    `).run(this.companyId, input.seat, input.nodeId, endpoint, tokenHash, seatEpoch, now, now)
    const saved = this.seatRecord(input.seat)
    if (saved === undefined) throw new HubError('not-found', 'seat was not saved')
    return saved
  }

  authenticate(token: string): HubSeatAuth | undefined {
    if (token === '') return undefined
    const row = this.db.prepare(
      'SELECT seat, node_id, seat_epoch FROM seats WHERE company_id = ? AND token_hash = ?',
    ).get(this.companyId, sha256(token))
    if (row === undefined) return undefined
    return { seat: String(row.seat), nodeId: String(row.node_id), seatEpoch: Number(row.seat_epoch) }
  }

  heartbeat(seat: string): void {
    this.db.prepare(
      'UPDATE seats SET last_seen = ? WHERE company_id = ? AND seat = ?',
    ).run(this.now(), this.companyId, seat)
  }

  listSeats(): readonly HubSeatRecord[] {
    const rows = this.db.prepare(
      'SELECT seat, node_id, endpoint, seat_epoch, updated_at, last_seen FROM seats WHERE company_id = ? ORDER BY seat',
    ).all(this.companyId) as Row[]
    return rows.map(row => this.seatFromRow(row))
  }

  /** Company-wide metadata only: per-seat consult/pending counts and final doc count. */
  companyPulse(): HubPulse {
    const seats = this.listSeats().map((seat) => {
      const consults = this.db.prepare(
        "SELECT COUNT(*) AS c FROM messages WHERE company_id = ? AND to_seat = ? AND kind = 'consult'",
      ).get(this.companyId, seat.seat) as Row
      const pending = this.db.prepare(
        "SELECT COUNT(*) AS c FROM messages WHERE company_id = ? AND to_seat = ? AND kind = 'consult' AND state IN ('pending', 'claimed')",
      ).get(this.companyId, seat.seat) as Row
      return { seat: seat.seat, consults: Number(consults.c), pending: Number(pending.c) }
    })
    const finalDocs = this.db.prepare(
      "SELECT COUNT(*) AS c FROM docs WHERE company_id = ? AND deleted = 0 AND path LIKE '%deliverables/%/final.md'",
    ).get(this.companyId) as Row
    return { seats, finalDocs: Number(finalDocs.c) }
  }

  claimOrSubscribe(input: ClaimOrSubscribeInput): HubMessageView {
    this.assertValidEndpoints(input.from, input.to, 'cannot consult own seat')
    if (input.threadKey.trim() === '') throw new HubError('invalid', 'threadKey must not be empty')
    if (input.prompt.trim() === '') throw new HubError('invalid', 'prompt must not be empty')
    const promptHash = sha256(input.prompt)
    return this.transaction(() => {
      this.assertSeatsRegistered(input.from, input.to)
      const existing = this.db.prepare(`
        SELECT * FROM messages
        WHERE company_id = ? AND from_seat = ? AND to_seat = ? AND thread_key = ? AND prompt_hash = ?
          AND kind = 'consult' AND state IN ('pending', 'claimed', 'done', 'failed')
        ORDER BY seq DESC LIMIT 1
      `).get(this.companyId, input.from, input.to, input.threadKey, promptHash)
      if (existing !== undefined) return this.messageView(existing)

      const maxRow = this.db.prepare(`
        SELECT COALESCE(MAX(attempt), 0) AS max_attempt FROM messages
        WHERE company_id = ? AND from_seat = ? AND to_seat = ? AND thread_key = ? AND prompt_hash = ? AND kind = 'consult'
      `).get(this.companyId, input.from, input.to, input.threadKey, promptHash)
      const attempt = Number(maxRow?.max_attempt ?? 0) + 1
      const dedupKey = sha256([this.companyId, input.from, input.to, input.threadKey, promptHash, String(attempt)].join('\0'))
      const id = `consult_${sha256(dedupKey).slice(0, 24)}`
      const now = this.now()
      this.db.prepare(`
        INSERT INTO messages (
          id, company_id, from_seat, to_seat, thread_key, kind, body, state, dedup_key,
          prompt_hash, attempt, parent_id, claim_token, lease_until, acked_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'consult', ?, 'pending', ?, ?, ?, NULL, NULL, NULL, NULL, ?, ?)
      `).run(id, this.companyId, input.from, input.to, input.threadKey, input.prompt, dedupKey,
        promptHash, attempt, now, now)
      const inserted = this.messageRow(id)
      if (inserted === undefined) throw new HubError('state', 'consult was not saved')
      return this.messageView(inserted)
    })
  }

  private expireStaleLeases(): void {
    const now = this.now()
    // BUG-1087：先走只读探针；无过期租约时不发 UPDATE 写事务，消除空闲长轮询写放大。
    const stale = this.db.prepare(`
      SELECT 1 FROM messages
      WHERE company_id = ? AND kind = 'consult' AND state = 'claimed'
        AND lease_until IS NOT NULL AND lease_until <= ?
      LIMIT 1
    `).get(this.companyId, now)
    if (stale === undefined) return
    this.db.prepare(`
      UPDATE messages
      SET state = 'pending', claim_token = NULL, lease_until = NULL, updated_at = ?
      WHERE company_id = ? AND kind = 'consult' AND state = 'claimed'
        AND lease_until IS NOT NULL AND lease_until <= ?
    `).run(now, this.companyId, now)
  }

  getMessage(id: string, seat: string): HubMessageView {
    this.expireStaleLeases()
    const row = this.messageRow(id)
    if (row === undefined) throw new HubError('not-found', 'message not found')
    if (seat !== String(row.from_seat) && seat !== String(row.to_seat)) {
      throw new HubError('forbidden', 'message is not visible to this seat')
    }
    return this.messageView(row)
  }

  listMessages(input: ListMessagesInput): readonly HubMessageView[] {
    this.expireStaleLeases()
    // BUG-855：把「seq > since 的新消息」与「旧 pending consult 补拉」分两路限流，
    // 避免低 seq 的 pending consult 占满 LIMIT 1000 饿死后续签核/回答通知。
    const since = input.since ?? 0
    const newClauses = ['company_id = ?', 'to_seat = ?', 'seq > ?']
    const newParams: Array<string | number> = [this.companyId, input.seat, since]
    if (input.kind !== undefined) { newClauses.push('kind = ?'); newParams.push(input.kind) }
    if (input.state !== undefined) { newClauses.push('state = ?'); newParams.push(input.state) }
    let rows = this.db.prepare(
      `SELECT * FROM messages WHERE ${newClauses.join(' AND ')} ORDER BY seq ASC LIMIT 1000`,
    ).all(...newParams) as Row[]
    const wantPending = (input.kind == null || input.kind === 'consult')
      && (input.state == null || input.state === 'pending')
    if (wantPending) {
      const pendingRows = this.db.prepare(
        "SELECT * FROM messages WHERE company_id = ? AND to_seat = ? AND kind = 'consult' AND state = 'pending' AND seq <= ? ORDER BY seq ASC LIMIT 1000",
      ).all(this.companyId, input.seat, since) as Row[]
      if (pendingRows.length > 0) {
        const seen = new Set(rows.map(row => String(row.id)))
        rows = [...rows, ...pendingRows.filter(row => !seen.has(String(row.id)))]
        rows.sort((a, b) => Number(a.seq) - Number(b.seq))
      }
    }
    return rows.map(row => this.messageView(row))
  }

  private loadOwnedConsultRow(id: string, seat: string, forbiddenMsg: string, nonConsultMsg: string): Row {
    this.expireStaleLeases()
    const row = this.messageRow(id)
    if (row === undefined) throw new HubError('not-found', 'message not found')
    if (String(row.to_seat) !== seat) throw new HubError('forbidden', forbiddenMsg)
    if (String(row.kind) !== 'consult') throw new HubError('state', nonConsultMsg)
    return row
  }

  claimMessage(id: string, seat: string, claimToken: string): HubMessageView {
    if (claimToken === '') throw new HubError('invalid', 'claimToken is required')
    return this.transaction(() => {
      const row = this.loadOwnedConsultRow(id, seat, 'only the target seat may claim', 'only consults can be claimed')
      if (String(row.state) === 'pending') {
        this.db.prepare(
          "UPDATE messages SET state = 'claimed', claim_token = ?, lease_until = ?, updated_at = ? WHERE id = ?",
        ).run(claimToken, this.now() + LEASE_MS, this.now(), id)
      } else if (String(row.state) === 'claimed' && !isNil(row.claim_token) && sameSecret(String(row.claim_token), claimToken)) {
        // Same worker re-claims/renews: extend its lease instead of letting a long turn expire.
        this.db.prepare('UPDATE messages SET lease_until = ?, updated_at = ? WHERE id = ?')
          .run(this.now() + LEASE_MS, this.now(), id)
        const renewed = this.messageRow(id)
        if (renewed == null) throw new HubError('state', 'message disappeared')
        return this.messageView(renewed)
      } else if (String(row.state) === 'claimed') {
        throw new HubError('conflict', 'message is already claimed by another worker')
      } else {
        throw new HubError('state', `cannot claim a ${String(row.state)} message`)
      }
      const saved = this.messageRow(id)
      if (saved === undefined) throw new HubError('state', 'message disappeared')
      return this.messageView(saved)
    })
  }

  postResult(
    id: string,
    seat: string,
    result: { readonly ok: boolean; readonly text?: string; readonly diagnostic?: string },
    claimToken: string,
  ): HubMessageView {
    return this.transaction(() => {
      const row = this.loadOwnedConsultRow(id, seat, 'only the target seat may post a result', 'only consults accept results')
      const state = String(row.state)
      if (state === 'done' || state === 'failed') {
        if (claimToken !== '' && !isNil(row.claim_token) && sameSecret(String(row.claim_token), claimToken)) {
          // BUG-969：仅当终态结果与本次提交结果一致时幂等返回 200；已失败行收到 ok:true 或不同文本须报 conflict。
          const existing = this.resultFor(id).result
          const sameOutcome = existing !== undefined
            && existing.ok === result.ok
            && (!result.ok || existing.text === result.text)
          if (sameOutcome) return this.messageView(row)
        }
        throw new HubError('conflict', 'claim token does not own this result')
      }
      if (state !== 'claimed') throw new HubError('state', `cannot post a result to a ${state} message`)
      if (claimToken === '' || isNil(row.claim_token) || !sameSecret(String(row.claim_token), claimToken)) {
        throw new HubError('conflict', 'claim token does not match the active claim')
      }
      if (result.ok && (isNil(result.text) || result.text.trim() === '')) {
        throw new HubError('invalid', 'successful result needs non-empty text')
      }
      this.finishMessage(row, result)
      const saved = this.messageRow(id)
      if (saved === undefined) throw new HubError('state', 'message disappeared')
      return this.messageView(saved)
    })
  }

  renewClaim(id: string, seat: string, claimToken: string): HubMessageView {
    if (claimToken === '') throw new HubError('invalid', 'claimToken is required')
    return this.transaction(() => {
      const row = this.loadOwnedConsultRow(id, seat, 'only the target seat may renew a claim', 'only consults have claims')
      if (String(row.state) !== 'claimed') throw new HubError('state', `cannot renew a ${String(row.state)} message`)
      if (isNil(row.claim_token) || !sameSecret(String(row.claim_token), claimToken)) throw new HubError('conflict', 'claim token does not match the active claim')
      this.db.prepare('UPDATE messages SET lease_until = ?, updated_at = ? WHERE id = ?')
        .run(this.now() + LEASE_MS, this.now(), id)
      const saved = this.messageRow(id)
      if (saved === undefined) throw new HubError('state', 'message disappeared')
      return this.messageView(saved)
    })
  }

  ackMessage(id: string, seat: string): HubMessageView {
    return this.transaction(() => {
      const row = this.messageRow(id)
      if (row === undefined) throw new HubError('not-found', 'message not found')
      if (String(row.from_seat) !== seat) throw new HubError('forbidden', 'only the requester may ack')
      if (String(row.kind) !== 'consult') throw new HubError('state', 'only consults can be acked')
      const state = String(row.state)
      if (state === 'acked') return this.messageView(row)
      if (state !== 'done' && state !== 'failed') throw new HubError('state', `cannot ack a ${state} message`)
      this.db.prepare('UPDATE messages SET state = ?, acked_at = ?, updated_at = ? WHERE id = ?')
        .run('acked', this.now(), this.now(), id)
      const saved = this.messageRow(id)
      if (saved === undefined) throw new HubError('state', 'message disappeared')
      return this.messageView(saved)
    })
  }

  cancelMessage(id: string, seat: string, reason = ''): HubMessageView {
    return this.transaction(() => {
      const row = this.messageRow(id)
      if (row === undefined) throw new HubError('not-found', 'message not found')
      if (String(row.from_seat) !== seat) throw new HubError('forbidden', 'only the requester may cancel')
      if (String(row.kind) !== 'consult') throw new HubError('state', 'only consults can be canceled')
      const state = String(row.state)
      if (state !== 'pending' && state !== 'claimed') return this.messageView(row)
      const now = this.now()
      this.db.prepare("UPDATE messages SET state = 'canceled', updated_at = ? WHERE id = ?").run(now, id)
      const cancelId = `cancel_${sha256(id).slice(0, 24)}`
      const dedupKey = `cancel:${id}`
      this.db.prepare(`
        INSERT OR IGNORE INTO messages (
          id, company_id, from_seat, to_seat, thread_key, kind, body, state, dedup_key,
          prompt_hash, attempt, parent_id, claim_token, lease_until, acked_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'cancel', ?, 'sent', ?, NULL, NULL, ?, NULL, NULL, NULL, ?, ?)
      `).run(cancelId, this.companyId, String(row.from_seat), String(row.to_seat), String(row.thread_key),
        JSON.stringify({ reason }), dedupKey, id, now, now)
      const saved = this.messageRow(id)
      if (saved === undefined) throw new HubError('state', 'message disappeared')
      return this.messageView(saved)
    })
  }

  postNotice(input: PostNoticeInput): HubMessageView {
    if (input.from.trim() === '' || input.to.trim() === '' || input.threadKey.trim() === '') {
      throw new HubError('invalid', 'notice needs from, to and threadKey')
    }
    this.assertValidEndpoints(input.from, input.to, 'cannot send notice to own seat')
    if (input.body.trim() === '') throw new HubError('invalid', 'notice body must not be empty')
    if (input.dedupKey !== undefined && input.dedupKey.trim() === '') {
      throw new HubError('invalid', 'dedupKey must not be blank')
    }
    // BUG-804：dedupKey 强制绑定 (companyId, from, to)，彻底消除跨席位泄密、抢注压制与空串全局碰撞。
    const baseKey = input.dedupKey !== undefined
      ? input.dedupKey.trim()
      : sha256([input.from, input.to, input.threadKey, input.body].join('\0'))
    const dedupKey = `notice:${this.companyId}:${input.from}:${input.to}:${baseKey}`
    return this.transaction(() => {
      this.assertSeatsRegistered(input.from, input.to)
      const existing = this.db.prepare('SELECT * FROM messages WHERE company_id = ? AND dedup_key = ?')
        .get(this.companyId, dedupKey)
      if (existing !== undefined) return this.messageView(existing)
      const id = `notice_${sha256(dedupKey).slice(0, 24)}`
      const now = this.now()
      this.db.prepare(`
        INSERT INTO messages (
          id, company_id, from_seat, to_seat, thread_key, kind, body, state, dedup_key,
          prompt_hash, attempt, parent_id, claim_token, lease_until, acked_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'notice', ?, 'sent', ?, NULL, NULL, ?, NULL, NULL, NULL, ?, ?)
      `).run(id, this.companyId, input.from, input.to, input.threadKey, input.body, dedupKey,
        input.parentId ?? null, now, now)
      const inserted = this.messageRow(id)
      if (inserted === undefined) throw new HubError('state', 'notice was not saved')
      return this.messageView(inserted)
    })
  }

  recoverClaimed(
    seat: string,
    diagnostic = 'duty worker restarted mid-turn; re-ask',
    options?: { readonly claimToken?: string; readonly onlyExpired?: boolean },
  ): number {
    return this.transaction(() => {
      // BUG-842：必须先看原本的 claimed 行再谈过期；先 expireStaleLeases 会把崩溃超时轮次
      // 改回 pending 并被重新认领执行（违反“不重跑”契约）。
      // BUG-969：支持按 claimToken / onlyExpired 做租约 fencing，并在回收后清空 claim_token。
      const clauses = ['company_id = ?', 'to_seat = ?', "kind = 'consult'", "state = 'claimed'"]
      const params: Array<string | number> = [this.companyId, seat]
      if (options?.claimToken !== undefined) {
        clauses.push('claim_token = ?')
        params.push(options.claimToken)
      }
      if (options?.onlyExpired === true) {
        clauses.push('lease_until <= ?')
        params.push(this.now())
      }
      const rows = this.db.prepare(`
        SELECT * FROM messages WHERE ${clauses.join(' AND ')}
        ORDER BY seq ASC
      `).all(...params) as Row[]
      for (const row of rows) {
        this.finishMessage(row, { ok: false, diagnostic })
        this.db.prepare('UPDATE messages SET claim_token = NULL WHERE id = ?').run(String(row.id))
      }
      return rows.length
    })
  }

  putDoc(input: PutDocInput): HubDocRecord {
    const owner = sharedDocOwner(input.path)
    if (owner === undefined) throw new HubError('forbidden', 'path is not a shared projection')
    if (owner === 'host') throw new HubError('forbidden', 'host-owned docs cannot be written by a node')
    if (owner !== input.seat) throw new HubError('forbidden', `path belongs to ${owner}`)
    return this.transaction(() => {
      const current = this.db.prepare(
        'SELECT version FROM docs WHERE company_id = ? AND path = ?',
      ).get(this.companyId, input.path)
      const currentVersion = current === undefined ? 0 : Number(current.version)
      if (input.ifMatch !== currentVersion) {
        throw new HubError('conflict', 'docs version mismatch', { currentVersion })
      }
      const now = this.now()
      const nextVersion = currentVersion + 1
      const body = input.deleted === true ? '' : input.text
      const digest = sha256(body)
      if (current === undefined) {
        this.db.prepare(`
          INSERT INTO docs (company_id, path, owner_seat, sha256, version, updated_at, deleted, scope, body)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'company', ?)
        `).run(this.companyId, input.path, owner, digest, nextVersion, now, input.deleted === true ? 1 : 0, body)
      } else {
        this.db.prepare(`
          UPDATE docs SET owner_seat = ?, sha256 = ?, version = ?, updated_at = ?, deleted = ?, scope = 'company', body = ?
          WHERE company_id = ? AND path = ?
        `).run(owner, digest, nextVersion, now, input.deleted === true ? 1 : 0, body, this.companyId, input.path)
      }
      return this.docRecord(input.path, true) as HubDocRecord
    })
  }

  getDoc(path: string): HubDocRecord | undefined {
    return this.docRecord(path, true)
  }

  listDocs(prefix = ''): readonly HubDocRecord[] {
    const rows = this.db.prepare(
      "SELECT * FROM docs WHERE company_id = ? AND path LIKE ? ESCAPE '\\' ORDER BY path",
    ).all(this.companyId, `${escapeSqlLike(prefix)}%`) as Row[]
    return rows.map(row => this.docFromRow(row, false))
  }

  private docRecord(path: string, includeText: boolean): HubDocRecord | undefined {
    const row = this.db.prepare(
      'SELECT * FROM docs WHERE company_id = ? AND path = ?',
    ).get(this.companyId, path)
    return row === undefined ? undefined : this.docFromRow(row, includeText)
  }

  private docFromRow(row: Row, includeText: boolean): HubDocRecord {
    return {
      path: String(row.path),
      ownerSeat: String(row.owner_seat),
      sha256: String(row.sha256),
      version: Number(row.version),
      updatedAt: Number(row.updated_at),
      deleted: Number(row.deleted) === 1,
      scope: String(row.scope),
      ...(includeText ? { text: String(row.body) } : {}),
    }
  }

  private finishMessage(row: Row, result: { readonly ok: boolean; readonly text?: string; readonly diagnostic?: string }): void {
    const state = result.ok ? 'done' : 'failed'
    const now = this.now()
    this.db.prepare('UPDATE messages SET state = ?, updated_at = ? WHERE id = ?')
      .run(state, now, String(row.id))
    const resultId = `result_${sha256(String(row.id)).slice(0, 24)}`
    const body = JSON.stringify({
      ok: result.ok,
      ...(result.text === undefined ? {} : { text: result.text }),
      ...(result.diagnostic === undefined ? {} : { diagnostic: result.diagnostic }),
    })
    this.db.prepare(`
      INSERT INTO messages (
        id, company_id, from_seat, to_seat, thread_key, kind, body, state, dedup_key,
        prompt_hash, attempt, parent_id, claim_token, lease_until, acked_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'result', ?, ?, ?, NULL, NULL, ?, NULL, NULL, NULL, ?, ?)
    `).run(resultId, this.companyId, String(row.to_seat), String(row.from_seat), String(row.thread_key),
      body, state, `result:${String(row.id)}`, String(row.id), now, now)
  }

  private messageRow(id: string): Row | undefined {
    return this.db.prepare(
      'SELECT * FROM messages WHERE company_id = ? AND id = ?',
    ).get(this.companyId, id)
  }

  private messageView(row: Row): HubMessageView {
    const id = String(row.id)
    const kind = String(row.kind) as HubMessageKind
    const state = String(row.state) as HubMessageState
    return {
      id,
      seq: Number(row.seq),
      fromSeat: String(row.from_seat),
      toSeat: String(row.to_seat),
      threadKey: String(row.thread_key),
      kind,
      state,
      body: String(row.body),
      ...(isNil(row.attempt) ? {} : { attempt: Number(row.attempt) }),
      ...(isNil(row.prompt_hash) ? {} : { promptHash: String(row.prompt_hash) }),
      ...(isNil(row.parent_id) ? {} : { parentId: String(row.parent_id) }),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      ...(isNil(row.acked_at) ? {} : { ackedAt: Number(row.acked_at) }),
      ...(kind === 'consult' ? this.resultFor(id) : {}),
    }
  }

  private resultFor(consultId: string): { readonly result?: HubMessageResult } {
    const row = this.db.prepare(
      "SELECT id, state, body FROM messages WHERE company_id = ? AND parent_id = ? AND kind = 'result' ORDER BY seq DESC LIMIT 1",
    ).get(this.companyId, consultId)
    if (row === undefined) return {}
    let bodyText: string | undefined
    let bodyDiagnostic: string | undefined
    try {
      const parsed: unknown = JSON.parse(String(row.body))
      const validated = z.object({
        text: z.string().optional(),
        diagnostic: z.string().optional(),
      }).safeParse(parsed)
      if (!validated.success) {
        return { result: { id: String(row.id), ok: false, diagnostic: 'malformed result body' } }
      }
      if (validated.data.text !== undefined) bodyText = validated.data.text
      if (validated.data.diagnostic !== undefined) bodyDiagnostic = validated.data.diagnostic
    } catch {
      return { result: { id: String(row.id), ok: false, diagnostic: 'malformed result body' } }
    }
    return {
      result: {
        id: String(row.id),
        ok: String(row.state) === 'done',
        ...(bodyText === undefined ? {} : { text: bodyText }),
        ...(bodyDiagnostic === undefined ? {} : { diagnostic: bodyDiagnostic }),
      },
    }
  }

  private assertValidEndpoints(from: string, to: string, selfMessage: string): void {
    if (!isRoleId(from) || !isRoleId(to)) {
      throw new HubError('invalid', 'from and to must be valid company roles')
    }
    if (from === to) throw new HubError('invalid', selfMessage)
  }

  private assertSeatsRegistered(from: string, to: string): void {
    if (this.seatRecord(from) === undefined) throw new HubError('not-found', `sender seat is not registered: ${from}`)
    if (this.seatRecord(to) === undefined) throw new HubError('not-found', `target seat is not registered: ${to}`)
  }

  private seatRecord(seat: string): HubSeatRecord | undefined {
    const row = this.db.prepare(
      'SELECT seat, node_id, endpoint, seat_epoch, updated_at, last_seen FROM seats WHERE company_id = ? AND seat = ?',
    ).get(this.companyId, seat)
    return row === undefined ? undefined : this.seatFromRow(row)
  }

  private seatFromRow(row: Row): HubSeatRecord {
    return {
      seat: String(row.seat),
      nodeId: String(row.node_id),
      endpoint: String(row.endpoint),
      seatEpoch: Number(row.seat_epoch),
      updatedAt: Number(row.updated_at),
      ...(isNil(row.last_seen) ? {} : { lastSeen: Number(row.last_seen) }),
    }
  }

  private transaction<T>(operation: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const value = operation()
      this.db.exec('COMMIT')
      const maxSeq = this.maxSeq()
      if (maxSeq > this.seqWatermark) {
        this.seqWatermark = maxSeq
        this.writeSeqWatermark()
      }
      return value
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function escapeSqlLike(value: string): string {
  return value.replace(/[\\%_]/gu, ch => `\\${ch}`)
}

function isNil(value: unknown): value is null | undefined {
  return value === null || typeof value === 'undefined'
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS hub_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS seats (
  company_id TEXT NOT NULL,
  seat TEXT NOT NULL,
  node_id TEXT NOT NULL,
  endpoint TEXT NOT NULL DEFAULT '',
  token_hash TEXT NOT NULL,
  seat_epoch INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_seen INTEGER,
  PRIMARY KEY (company_id, seat)
);
CREATE TABLE IF NOT EXISTS messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  company_id TEXT NOT NULL,
  from_seat TEXT NOT NULL,
  to_seat TEXT NOT NULL,
  thread_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  body TEXT NOT NULL,
  state TEXT NOT NULL,
  dedup_key TEXT NOT NULL UNIQUE,
  prompt_hash TEXT,
  attempt INTEGER,
  parent_id TEXT,
  claim_token TEXT,
  lease_until INTEGER,
  acked_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_to_seq ON messages(company_id, to_seat, seq);
CREATE INDEX IF NOT EXISTS idx_messages_lookup ON messages(company_id, from_seat, to_seat, thread_key, prompt_hash, seq);
CREATE INDEX IF NOT EXISTS idx_messages_parent ON messages(company_id, parent_id, kind);
CREATE TABLE IF NOT EXISTS docs (
  company_id TEXT NOT NULL,
  path TEXT NOT NULL,
  owner_seat TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  version INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  scope TEXT NOT NULL,
  body TEXT NOT NULL,
  PRIMARY KEY (company_id, path)
);
`

/** Constant-time secret comparison via SHA-256 digests so lengths do not leak (BUG-1076 / BUG-1087). */
export function sameSecret(left: string, right: string): boolean {
  const a = createHash('sha256').update(left).digest()
  const b = createHash('sha256').update(right).digest()
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Resolve after `ms` or immediately once `signal` aborts (shared by Hub server and duty worker). */
export function sleepWithSignal(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = (): void => {
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      resolve()
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}
