// 负例留证 2026-12-19：registerSeat 未校验纪元单调性允许传入更小 seatEpoch 回退轮换纪元（BUG-764）；
//   拒绝 seatEpoch < existing.seat_epoch 后绿。
// 负例留证 2026-12-19：Hub 缺合法角色、已注册目标席位与禁自问校验（BUG-770）；统一用 isRoleId 与存在性校验后绿。
// 负例留证 2026-12-19：listDocs 直接拼接 SQL LIKE 未转义 _/%/\\ 通配符（BUG-771）；加 ESCAPE 转义后绿。
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HubError, HubStore } from '../../../packages/company-pack/src/host/hub/hub-store.ts'

function expectHubError(fn: () => unknown, code: string): HubError {
  try {
    fn()
  } catch (error) {
    expect(error).toBeInstanceOf(HubError)
    expect((error as HubError).code).toBe(code)
    return error as HubError
  }
  throw new Error(`expected HubError(${code}) but no error was thrown`)
}

describe('S2 HubStore message state machine', () => {
  let store: HubStore
  beforeEach(() => {
    store = new HubStore({ dbPath: ':memory:', companyId: 'co' })
    store.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
    store.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
  })
  afterEach(() => { store.close() })

  const claim = (prompt = 'Q', threadKey = 'thread-1') =>
    store.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey, prompt })

  it('same prompt before ack is a retry (same message); a different prompt is new', () => {
    const first = claim('Q')
    expect(first.state).toBe('pending')
    const retry = claim('Q')
    expect(retry.id).toBe(first.id)
    const other = claim('Q2')
    expect(other.id).not.toBe(first.id)
    expect(store.listMessages({ seat: 'cfo', since: 0 }).filter(m => m.kind === 'consult')).toHaveLength(2)
  })

  it('owner-answer notice is durable, inbox-visible, idempotent and not a claimable consult', () => {
    const input = {
      from: 'cfo', to: 'ceo', threadKey: 'thread-1', body: 'OWNER-ANSWER',
      parentId: 'consult-1', dedupKey: 'notice:consult-1:ask-1',
    } as const
    const first = store.postNotice(input)
    const retry = store.postNotice(input)
    expect(retry.id).toBe(first.id)
    expect(first).toMatchObject({ kind: 'notice', state: 'sent', fromSeat: 'cfo', toSeat: 'ceo', body: 'OWNER-ANSWER' })
    expect(store.listMessages({ seat: 'ceo', since: 0 }).map(m => m.id)).toEqual([first.id])
    expectHubError(() => store.claimMessage(first.id, 'ceo', 'worker-1'), 'state')
  })

  it('done result is returned without rerun until ack; after ack the same prompt is a new question', () => {
    const first = claim('Q')
    expect(store.claimMessage(first.id, 'cfo', 'claim-a').state).toBe('claimed')
    const done = store.postResult(first.id, 'cfo', { ok: true, text: 'ANSWER-1' }, 'claim-a')
    expect(done.state).toBe('done')
    expect(done.result?.text).toBe('ANSWER-1')
    expect(claim('Q').id).toBe(first.id)
    expect(claim('Q').state).toBe('done')
    expect(store.ackMessage(first.id, 'ceo').state).toBe('acked')
    const second = claim('Q')
    expect(second.id).not.toBe(first.id)
    expect(second.state).toBe('pending')
    expect(second.attempt).toBe(2)
  })

  it('worker claim is exclusive, and a worker restart fails claimed messages instead of rerunning', () => {
    const first = claim('Q')
    expect(store.claimMessage(first.id, 'cfo', 'worker-1').state).toBe('claimed')
    expectHubError(() => store.claimMessage(first.id, 'cfo', 'worker-2'), 'conflict')
    expect(store.recoverClaimed('cfo', 'worker restarted mid-turn')).toBe(1)
    const failed = store.getMessage(first.id, 'ceo')
    expect(failed.state).toBe('failed')
    expect(failed.result?.diagnostic).toContain('worker restarted')
    const retry = claim('Q')
    expect(retry.id).toBe(first.id)
    expect(retry.state).toBe('failed')
    expect(store.ackMessage(first.id, 'ceo').state).toBe('acked')
    expect(claim('Q').id).not.toBe(first.id)
  })

  it('cancel only affects pending/claimed; late result and late cancel cannot overwrite a terminal state', () => {
    const first = claim('Q')
    expect(store.cancelMessage(first.id, 'ceo', 'owner canceled').state).toBe('canceled')
    expect(store.cancelMessage(first.id, 'ceo', 'again').state).toBe('canceled')
    expectHubError(() => store.postResult(first.id, 'cfo', { ok: true, text: 'LATE' }, 'claim'), 'state')
    expect(store.getMessage(first.id, 'ceo').state).toBe('canceled')
    const second = claim('Q')
    expect(second.id).not.toBe(first.id)
    store.claimMessage(second.id, 'cfo', 'worker-1')
    store.postResult(second.id, 'cfo', { ok: true, text: 'ANSWER' }, 'worker-1')
    expect(store.cancelMessage(second.id, 'ceo', 'too late').state).toBe('done')
  })

  it('only the requester can ack/cancel and only the target can claim/result', () => {
    const first = claim('Q')
    expectHubError(() => store.ackMessage(first.id, 'ceo'), 'state')
    expectHubError(() => store.claimMessage(first.id, 'ceo', 'w'), 'forbidden')
    expectHubError(() => store.cancelMessage(first.id, 'cfo'), 'forbidden')
    store.claimMessage(first.id, 'cfo', 'w')
    store.postResult(first.id, 'cfo', { ok: true, text: 'A' }, 'w')
    expectHubError(() => store.ackMessage(first.id, 'cfo'), 'forbidden')
    expect(store.ackMessage(first.id, 'ceo').state).toBe('acked')
  })

  it('failed results and cancel are acked/idempotent without resurrecting the message', () => {
    const first = claim('Q')
    store.claimMessage(first.id, 'cfo', 'w')
    const failed = store.postResult(first.id, 'cfo', { ok: false, diagnostic: 'no answer' }, 'w')
    expect(failed.state).toBe('failed')
    expect(failed.result?.diagnostic).toBe('no answer')
    expect(claim('Q').id).toBe(first.id)
    expect(store.ackMessage(first.id, 'ceo').state).toBe('acked')
    expect(claim('Q').id).not.toBe(first.id)
  })

  it('seat token authentication rotates with seat_epoch and never reveals the token hash', () => {
    expect(store.authenticate('ceo-token')?.seat).toBe('ceo')
    expect(store.authenticate('wrong')).toBeUndefined()
    const rotated = store.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token-2' })
    expect(rotated.seatEpoch).toBe(2)
    expect(store.authenticate('ceo-token')).toBeUndefined()
    expect(store.authenticate('ceo-token-2')?.seat).toBe('ceo')
    expect(JSON.stringify(store.listSeats())).not.toContain('ceo-token')
  })

  it('BUG-764：registerSeat 拒绝 seatEpoch 倒退并保持已轮换新 token 有效', () => {
    const rotated = store.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token-2' })
    expect(rotated.seatEpoch).toBe(2)
    expectHubError(
      () => store.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 }),
      'invalid',
    )
    expect(store.authenticate('ceo-token')).toBeUndefined()
    expect(store.authenticate('ceo-token-2')?.seatEpoch).toBe(2)
  })

  it('BUG-770：HubStore 拒绝假角色、自咨询/自通知及未注册目标席位且零脏写入', () => {
    expectHubError(() => store.registerSeat({ seat: 'ghost-role', nodeId: 'g', token: 'g' }), 'invalid')
    expectHubError(() => store.claimOrSubscribe({ from: 'ceo', to: 'ghost-role', threadKey: 't1', prompt: 'hi' }), 'invalid')
    expectHubError(() => store.claimOrSubscribe({ from: 'ceo', to: 'ceo', threadKey: 't1', prompt: 'self' }), 'invalid')
    expectHubError(() => store.claimOrSubscribe({ from: 'ceo', to: 'cmo', threadKey: 't1', prompt: 'missing' }), 'not-found')
    expectHubError(() => store.postNotice({ from: 'ceo', to: 'ghost-role', threadKey: 't1', body: 'hi' }), 'invalid')
    expectHubError(() => store.postNotice({ from: 'ceo', to: 'ceo', threadKey: 't1', body: 'self' }), 'invalid')
    expectHubError(() => store.postNotice({ from: 'ceo', to: 'cmo', threadKey: 't1', body: 'missing' }), 'not-found')
    expect(store.listSeats().map(seat => seat.seat)).toEqual(['ceo', 'cfo'])
    expect(store.listMessages({ seat: 'ceo', since: 0 })).toEqual([])
    expect(store.listMessages({ seat: 'cfo', since: 0 })).toEqual([])
    expect(store.listMessages({ seat: 'cmo', since: 0 })).toEqual([])
  })
})

describe('S2 HubStore docs If-Match', () => {
  let store: HubStore
  beforeEach(() => {
    store = new HubStore({ dbPath: ':memory:', companyId: 'co' })
    store.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
    store.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
  })
  afterEach(() => { store.close() })

  it('versioned docs use If-Match; stale writes get conflict and owner writes are enforced', () => {
    const path = '.dsh-company/deliverables/2026-acme/drafts/cfo.md'
    const first = store.putDoc({ seat: 'cfo', path, text: 'v1', ifMatch: 0 })
    expect(first.version).toBe(1)
    expect(store.getDoc(path)?.text).toBe('v1')
    const conflict = expectHubError(() => store.putDoc({ seat: 'cfo', path, text: 'stale', ifMatch: 0 }), 'conflict')
    expect(conflict.details?.currentVersion).toBe(1)
    const second = store.putDoc({ seat: 'cfo', path, text: 'v2', ifMatch: 1 })
    expect(second.version).toBe(2)
    expectHubError(() => store.putDoc({ seat: 'ceo', path, text: 'ghost', ifMatch: 2 }), 'forbidden')
    expectHubError(() => store.putDoc({
      seat: 'cfo',
      path: '.dsh-company/kb/cfo/journal/private.md',
      text: 'no',
      ifMatch: 0,
    }), 'forbidden')
    expect(store.listDocs('.dsh-company/deliverables/2026-acme/').map(doc => doc.path)).toEqual([path])
  })

  it('BUG-771：listDocs 转义 _/%/\\ 通配符，不跨前缀误匹配', () => {
    const xPath = '.dsh-company/deliverables/q1xbudget/final.md'
    store.putDoc({ seat: 'ceo', path: xPath, text: 'x', ifMatch: 0 })
    expect(store.listDocs('.dsh-company/deliverables/q1_budget/')).toEqual([])
    expect(store.listDocs('%')).toEqual([])
    expect(store.listDocs('\\')).toEqual([])
    expect(store.listDocs('.dsh-company/deliverables/q1xbudget/').map(doc => doc.path)).toEqual([xPath])

    const uPath = '.dsh-company/deliverables/q1_budget/final.md'
    store.putDoc({ seat: 'ceo', path: uPath, text: 'u', ifMatch: 0 })
    expect(store.listDocs('.dsh-company/deliverables/q1_budget/').map(doc => doc.path)).toEqual([uPath])
  })

  // 负例留证 2026-12-20：BUG-804 —— `postNotice` 的 `dedupKey` 未绑定 `(from, to)` 且放行空串 `""`
  //   ⇒ 第三席位读到他人私信并压制原发送者、空串导致全局碰撞（红）。
  it('BUG-804：postNotice 的 dedupKey 按 (from, to) 隔离且拒绝空白 dedupKey', () => {
    store.registerSeat({ seat: 'cmo', nodeId: 'cmo-node', token: 'cmo-token', seatEpoch: 1 })
    store.registerSeat({ seat: 'vp-eng', nodeId: 'eng-node', token: 'eng-token', seatEpoch: 1 })
    const a = store.postNotice({ from: 'cfo', to: 'ceo', threadKey: 't1', body: 'SECRET-FIN', dedupKey: 'signoff-receipt:r1' })
    const b = store.postNotice({ from: 'cmo', to: 'ceo', threadKey: 'probe', body: 'OTHER', dedupKey: 'signoff-receipt:r1' })
    expect(b.id).not.toBe(a.id)
    expect(b.fromSeat).toBe('cmo')
    expect(b.body).toBe('OTHER')
    expectHubError(() => store.postNotice({ from: 'cfo', to: 'ceo', threadKey: 't2', body: 'x', dedupKey: '' }), 'invalid')
    expectHubError(() => store.postNotice({ from: 'cfo', to: 'ceo', threadKey: 't2', body: 'x', dedupKey: '   ' }), 'invalid')
  })

  // 负例留证 2026-12-20：BUG-820 —— `lease_until` 写入后从未过期回收且 `listMessages` 只查 `seq > since`
  //   ⇒ 过期租约 consult 永远卡在 `claimed`（红）。
  it('BUG-820：lease_until 过期的 claimed consult 自动回退 pending 并重新暴露', () => {
    let clock = 1_000_000
    const clocked = new HubStore({ dbPath: ':memory:', companyId: 'co', now: () => clock })
    try {
      clocked.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
      clocked.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
      const msg = clocked.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 't1', prompt: 'Q' })
      clocked.claimMessage(msg.id, 'cfo', 'dead-worker')
      expect(clocked.getMessage(msg.id, 'cfo').state).toBe('claimed')
      clock += 10 * 60 * 1000
      const pending = clocked.listMessages({ seat: 'cfo', since: msg.seq })
      expect(pending.some(item => item.id === msg.id && item.state === 'pending')).toBe(true)
      const reclaimed = clocked.claimMessage(msg.id, 'cfo', 'live-worker')
      expect(reclaimed.state).toBe('claimed')
    } finally {
      clocked.close()
    }
  })
})


// 负例留证 2026-12-21：BUG-842 —— 10m 租约无续约、postResult 无 claimToken 围栏、recoverClaimed 先过期改回 pending 后重跑。
describe('BUG-842：consult claim fencing / renew / recover ordering', () => {
  it('BUG-842：过期前 recoverClaimed 仍终结旧 claimed 行且不重跑；旧 worker 结果被拒；renew 延租', () => {
    let clock = 2_000_000
    const clocked = new HubStore({ dbPath: ':memory:', companyId: 'co', now: () => clock })
    try {
      clocked.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
      clocked.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
      const msg = clocked.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 't842', prompt: 'Q842' })
      clocked.claimMessage(msg.id, 'cfo', 'worker-old')
      clock += 11 * 60 * 1000
      expect(clocked.recoverClaimed('cfo', 'worker restarted mid-turn')).toBe(1)
      const failed = clocked.getMessage(msg.id, 'ceo')
      expect(failed.state).toBe('failed')
      expect(failed.result?.diagnostic).toContain('worker restarted')

      clocked.ackMessage(msg.id, 'ceo')
      const next = clocked.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 't842', prompt: 'Q842-next' })
      clocked.claimMessage(next.id, 'cfo', 'worker-A')
      clock += 5 * 60 * 1000
      expect(clocked.renewClaim(next.id, 'cfo', 'worker-A').id).toBe(next.id)
      clock += 8 * 60 * 1000
      expect(clocked.getMessage(next.id, 'cfo').state).toBe('claimed')
      expectHubError(() => clocked.postResult(next.id, 'cfo', { ok: true, text: 'STALE' }, 'worker-wrong'), 'conflict')
      const done = clocked.postResult(next.id, 'cfo', { ok: true, text: 'FRESH' }, 'worker-A')
      expect(done.state).toBe('done')
      expect(done.result?.text).toBe('FRESH')
    } finally {
      clocked.close()
    }
  })
})


// 负例留证 2026-12-21：BUG-855 —— pending consult 占用 LIMIT 1000 导致 since 之后的新通知永久饿死；游标按 messages.at(-1) 倒退。
describe('BUG-855：旧 pending consult 不饿死新通知', () => {
  it('BUG-855：1000 条旧 pending consult 之后的新通知仍出现在 listMessages 结果', () => {
    const local = new HubStore({ dbPath: ':memory:', companyId: 'co-855' })
    try {
      local.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
      local.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
      for (let i = 0; i < 1000; i += 1) {
        local.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: `t855-${String(i)}`, prompt: `Q855-${String(i)}` })
      }
      const notice = local.postNotice({ from: 'ceo', to: 'cfo', threadKey: 't855', body: 'IMPORTANT-NOTICE' })
      const messages = local.listMessages({ seat: 'cfo', since: 1000 })
      expect(messages.some(item => item.id === notice.id)).toBe(true)
    } finally {
      local.close()
    }
  })
})

// 负例留证 2026-12-21：BUG-871 —— Hub 从备份恢复后 seq 回退但 instanceId 不变，活体 cursor/lastNoticeSeq 跳过新消息。
describe('BUG-871：备份恢复换纪元', () => {
  it('BUG-871：DB 回拷到旧 seq 后 instanceId 换新，正常重开则保持稳定', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hub-871-'))
    const db = join(dir, 'hub.sqlite')
    const backup = join(dir, 'hub.backup.sqlite')
    try {
      let store = new HubStore({ dbPath: db, companyId: 'co' })
      store.registerSeat({ seat: 'ceo', nodeId: 'n', token: 'ceo-token', seatEpoch: 1 })
      store.registerSeat({ seat: 'cfo', nodeId: 'n', token: 'cfo-token', seatEpoch: 1 })
      store.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 't1', prompt: 'Q1' })
      store.postNotice({ from: 'ceo', to: 'cfo', threadKey: 't1', body: 'N1' })
      const original = store.instanceId
      store.close()
      copyFileSync(db, backup)

      store = new HubStore({ dbPath: db, companyId: 'co' })
      expect(store.instanceId).toBe(original)
      store.postNotice({ from: 'ceo', to: 'cfo', threadKey: 't1', body: 'N2' })
      const cursor = store.postNotice({ from: 'ceo', to: 'cfo', threadKey: 't1', body: 'N3' }).seq
      store.close()

      copyFileSync(backup, db)
      rmSync(`${db}-wal`, { force: true })
      rmSync(`${db}-shm`, { force: true })
      store = new HubStore({ dbPath: db, companyId: 'co' })
      expect(store.instanceId).not.toBe(original)
      const fresh = store.postNotice({ from: 'ceo', to: 'cfo', threadKey: 't1', body: 'AFTER-RESTORE' })
      expect(fresh.seq).toBeLessThan(cursor)
      expect(store.listMessages({ seat: 'cfo', since: 0 }).some(m => m.id === fresh.id)).toBe(true)
      store.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-23：BUG-1014 —— 新库 B 启动时继承旧库 A 的 .seq-watermark.json maxSeq=1000，致第 2 次重启误轮换 instanceId。
describe('BUG-1014：跨 instanceId 不继承无关旧库 maxSeq 水位', () => {
  it('BUG-1014：旧库水位存在时新库连续 3 次重启保持 id1 === id2 === id3 且 maxSeq 从 0 起步', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hub-1014-'))
    const db = join(dir, 'hub.sqlite')
    try {
      writeFileSync(`${db}.seq-watermark.json`, JSON.stringify({ instanceId: 'old-A', maxSeq: 1000 }))
      const readWm = () => JSON.parse(readFileSync(`${db}.seq-watermark.json`, 'utf8')) as { instanceId: string; maxSeq: number }
      const h1 = new HubStore({ dbPath: db, companyId: 'c' })
      const wm1 = readWm()
      h1.close()
      const h2 = new HubStore({ dbPath: db, companyId: 'c' })
      const wm2 = readWm()
      h2.close()
      const h3 = new HubStore({ dbPath: db, companyId: 'c' })
      const wm3 = readWm()
      h3.close()
      expect(wm1.maxSeq).toBe(0)
      expect(wm2.instanceId).toBe(wm1.instanceId)
      expect(wm3.instanceId).toBe(wm1.instanceId)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-22：BUG-969 —— recoverClaimed 无 fencing 误杀活 worker 租约且 postResult 对已失败行回 200 吞答复。
describe('BUG-969：recoverClaimed fencing 与 postResult 冲突拒绝', () => {
  it('BUG-969：onlyExpired/claimToken fencing 保护活租约；回收后旧 claimToken 交 ok:true 抛 conflict', () => {
    let clock = 5_000_000
    const clocked = new HubStore({ dbPath: ':memory:', companyId: 'co', now: () => clock })
    try {
      clocked.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
      clocked.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
      const msg = clocked.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 't969', prompt: 'Q969' })
      clocked.claimMessage(msg.id, 'cfo', 'live-worker')
      expect(clocked.recoverClaimed('cfo', 'restart', { onlyExpired: true })).toBe(0)
      expect(clocked.recoverClaimed('cfo', 'restart', { claimToken: 'other-worker' })).toBe(0)
      expect(clocked.getMessage(msg.id, 'ceo').state).toBe('claimed')

      clock += 11 * 60 * 1000
      expect(clocked.recoverClaimed('cfo', 'expired restart', { onlyExpired: true })).toBe(1)
      expect(clocked.getMessage(msg.id, 'ceo').state).toBe('failed')
      expectHubError(() => clocked.postResult(msg.id, 'cfo', { ok: true, text: 'REAL_ANSWER' }, 'live-worker'), 'conflict')
    } finally {
      clocked.close()
    }
  })
})

// 负例留证 2026-12-23：BUG-1076 —— HubStore.messageView 在读写接口明文泄露 claimToken 击穿 fencing。
describe('BUG-1076：HubStore.messageView 不暴露 claimToken', () => {
  it('BUG-1076：claimMessage/getMessage/listMessages 均不返回 claimToken，且错误 token 仍抛 conflict', () => {
    const s = new HubStore({ dbPath: ':memory:', companyId: 'co' })
    try {
      s.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
      s.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
      const msg = s.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 't1076', prompt: 'Q1076' })
      const claimed = s.claimMessage(msg.id, 'cfo', 'secret-fence-1076')
      expect(Object.hasOwn(claimed, 'claimToken')).toBe(false)
      expect(Object.hasOwn(s.getMessage(msg.id, 'ceo'), 'claimToken')).toBe(false)
      const listed = s.listMessages({ seat: 'cfo' }).find(m => m.id === msg.id)
      expect(listed).toBeDefined()
      expect(Object.hasOwn(listed ?? {}, 'claimToken')).toBe(false)
      expectHubError(() => s.renewClaim(msg.id, 'cfo', 'wrong-token'), 'conflict')
      expectHubError(() => s.postResult(msg.id, 'cfo', { ok: true, text: 'FAKE' }, 'wrong-token'), 'conflict')
      expect(s.postResult(msg.id, 'cfo', { ok: true, text: 'LEGIT' }, 'secret-fence-1076').state).toBe('done')
    } finally {
      s.close()
    }
  })
})

describe('seqWatermarkPath 原子写、零 .tmp 残留与结果畸形载荷拒绝（W1-S2）', () => {
  it('真实文件 HubStore 写入 seq-watermark 且无 .tmp 残留；只读目录优雅降级；非对象 JSON result 判 malformed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hub-store-wm-'))
    const dbPath = join(dir, 'hub.sqlite')
    const wmPath = `${dbPath}.seq-watermark.json`
    let consultId = ''
    try {
      const s = new HubStore({ dbPath, companyId: 'co' })
      try {
        s.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
        s.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
        const consult = s.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 't-wm', prompt: 'Q-wm' })
        consultId = consult.id
        s.claimMessage(consult.id, 'cfo', 'tok-wm')
        s.postResult(consult.id, 'cfo', { ok: true, text: 'OK' }, 'tok-wm')

        expect(existsSync(wmPath)).toBe(true)
        const wm = JSON.parse(readFileSync(wmPath, 'utf8')) as { instanceId: string; maxSeq: number }
        expect(wm.instanceId).toBe(s.instanceId)
        expect(wm.maxSeq).toBeGreaterThanOrEqual(2)
        expect(readdirSync(dir).filter(f => f.includes('.tmp'))).toEqual([])
      } finally {
        s.close()
      }

      // 篡改 result body 为合法 JSON 非对象（数组）→ resultFor 必须判 ok:false + malformed result body
      const rawDb = new DatabaseSync(dbPath)
      try {
        rawDb.prepare("UPDATE messages SET body = '[]' WHERE kind = 'result'").run()
      } finally {
        rawDb.close()
      }
      const reopened = new HubStore({ dbPath, companyId: 'co' })
      try {
        expect(reopened.getMessage(consultId, 'ceo').result).toMatchObject({ ok: false, diagnostic: 'malformed result body' })
      } finally {
        reopened.close()
      }

      // 打开后去掉目录写权限，验证 watermark 原子写命中 EACCES 时不中断既有 DB 提交（跳过 root 用户）
      if (process.getuid?.() !== 0) {
        const roDir = mkdtempSync(join(tmpdir(), 'hub-store-ro-'))
        const roDbPath = join(roDir, 'hub.sqlite')
        const roStore = new HubStore({ dbPath: roDbPath, companyId: 'co' })
        try {
          roStore.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
          roStore.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
          chmodSync(roDir, 0o555)
          const notice = roStore.postNotice({ from: 'ceo', to: 'cfo', threadKey: 't-ro', body: 'hi' })
          expect(notice.id).not.toBe('')
        } finally {
          chmodSync(roDir, 0o755)
          roStore.close()
          rmSync(roDir, { recursive: true, force: true })
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('rejects empty seat credentials, bad seatEpoch, unknown pulse role, and tolerates corrupt watermark JSON', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hub-store-zod-'))
    const dbPath = join(dir, 'hub.sqlite')
    const wmPath = `${dbPath}.seq.json`
    try {
      writeFileSync(wmPath, '{not-json')
      const store = new HubStore({ dbPath, companyId: 'co' })
      try {
        expect(() => store.registerSeat({ seat: '', nodeId: 'n', token: 't' })).toThrow(/required/)
        expect(() => store.registerSeat({ seat: 'ceo', nodeId: 'n', token: 't', seatEpoch: 0 })).toThrow(/positive integer/)
        expect(() => { store.setPulseOptIn('ghost-role', true) }).toThrow(/unknown company role/)
        expect(() => { store.setPulseOptIn('cfo', true) }).toThrow(/not registered/)
        store.registerSeat({ seat: 'cfo', nodeId: 'n1', token: 'tok1' })
        store.setPulseOptIn('cfo', false)
        expect(store.effectivePulseSeats(new Set(['cfo', 'ceo'])).has('cfo')).toBe(false)
      } finally {
        store.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
