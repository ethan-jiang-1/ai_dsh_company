// 负例留证 2026-12-19：若 deriveFourBuckets 在 single-host 泄露多节点条目、未按 chairmanPinned 置顶、
// 或 decodeHubNoticePayload 丢弃旧纯文本 owner-answer 兼容，下列断言即红。
// 负例留证 2026-12-20：BUG-775（escalation 被丢）、BUG-779（同 dutySessionId 多条 needs-owner 被折叠）、
// BUG-795（outboundBySeat 只留最后一条）、BUG-781（signoff receipt 不更新 outbound）、BUG-776（inbox 文本无界）。
/**
 * 证明什么：结构化 Hub notice 信封编解码（含 S3 旧纯文本 owner-answer 兼容）、持久化协作收件箱
 * 有界去重与解析、以及「找我的事」四桶纯派生契约（single-host 零噪音 / multi-node 四桶齐全）。
 * 不证明什么：node:fs 原子落盘与 Hub HTTP 分发（见 `tests/host/company-node/`）。
 */
import { describe, expect, it } from 'vitest'
import {
  advanceNoticeSeq,
  decodeHubNoticePayload,
  deriveFourBuckets,
  EMPTY_COLLABORATION_INBOX,
  encodeHubNoticePayload,
  applySignoffReceipt,
  boundCollaborationInbox,
  COLLABORATION_INBOX_MAX_BYTES,
  COLLABORATION_INBOX_TEXT_LIMIT,
  parseCollaborationInbox,
  parseCollaborationInboxResult,
  queuePendingOwnerAnswer,
  recordOutboundConsult,
  dutyAnsweredStatus,
  upsertDutyAnsweredEntry,
  upsertIncomingSuggestion,
  upsertOutboundSignoff,
  upsertSignoffRequest,
} from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'

// 负例留证 2026-12-20：BUG-807 —— 放开纯文本 owner-answer 或允许 applySignoffReceipt 改写入站 signoffRequests ⇒ 下列断言即红。
describe('collaboration-inbox (2B-2)', () => {
  it('round-trips every structured notice subtype and rejects plain-text owner-answer envelopes (BUG-807)', () => {
    const samples = [
      { kind: 'suggestion' as const, suggestionId: 'sug-1', expectation: 'List assumptions', body: 'Detail', work: 'Q4', chairmanPinned: true },
      { kind: 'suggestion-receipt' as const, suggestionId: 'sug-1', localRecordId: 'rec-1', outcome: 'adopted' as const, methodSlug: 'rule-1', decidedAt: '2026-12-19T00:00:00.000Z' },
      { kind: 'signoff-request' as const, requestId: 'sig-1', line: 'margin-floor', summary: '20% discount', detail: 'Compare A/B', deliverableSlug: 'motion-alpha', requesterSessionId: 'ceo-s1' },
      { kind: 'signoff-receipt' as const, requestId: 'sig-1', deliverableSlug: 'motion-alpha', role: 'cfo', decision: 'allowed-once', path: '.dsh-company/deliverables/motion-alpha/signoffs/cfo.md', decidedAt: '2026-12-19T01:00:00.000Z' },
      { kind: 'duty-correction' as const, consultId: 'c-1', dutySessionId: 'duty-abc-g1', text: 'Corrected floor note' },
    ]
    for (const sample of samples) {
      const encoded = encodeHubNoticePayload(sample)
      expect(decodeHubNoticePayload(encoded)).toEqual(sample)
    }
    // BUG-807：纯文本 notice 不再解为 owner-answer，防止同行无关联唤醒全权会话。
    const legacy = decodeHubNoticePayload('[cfo duty follow-up - owner answered]\nCFO-OWNER-CONFIRMED')
    expect(legacy).toEqual({
      kind: 'ignored-invalid',
      reason: 'missing-envelope-prefix',
    })
    expect(decodeHubNoticePayload('dsh-notice:v1:{broken').kind).toBe('ignored-invalid')
    expect(decodeHubNoticePayload('dsh-notice:v1:{"kind":"future-v9","text":"hi"}').kind).toBe('ignored-invalid')
  })

  it('keeps single-host quiet and produces all four buckets in multi-node mode', () => {
    let inbox = EMPTY_COLLABORATION_INBOX
    inbox = upsertDutyAnsweredEntry(inbox, {
      consultId: 'consult-1',
      dutySessionId: 'duty-1-g1',
      fromSeat: 'ceo',
      threadKey: 'ceo-s1',
      promptSummary: 'Check Q4 margin',
      replySummary: 'Draft margin is 28%',
      status: 'needs-owner',
      updatedAt: '2026-12-19T00:00:00.000Z',
    })
    inbox = upsertDutyAnsweredEntry(inbox, {
      consultId: 'consult-2',
      dutySessionId: 'duty-2-g1',
      fromSeat: 'cmo',
      threadKey: 'cmo-s1',
      promptSummary: 'Promo budget?',
      replySummary: 'Non-final reference',
      status: 'tier1-answered',
      updatedAt: '2026-12-19T00:05:00.000Z',
    })
    inbox = upsertIncomingSuggestion(inbox, {
      hubMessageId: 'msg-regular',
      suggestionId: 'sug-reg',
      fromSeat: 'cmo',
      expectation: 'Peer note',
      body: 'body',
      chairmanPinned: false,
      localRecordId: 'rec-reg',
      status: 'open',
      createdAt: '2026-12-19T00:10:00.000Z',
    })
    inbox = upsertIncomingSuggestion(inbox, {
      hubMessageId: 'msg-chair',
      suggestionId: 'sug-chair',
      fromSeat: 'ceo',
      expectation: 'Chairman note',
      body: 'body',
      chairmanPinned: true,
      localRecordId: 'rec-chair',
      status: 'open',
      createdAt: '2026-12-19T00:01:00.000Z',
    })
    inbox = upsertSignoffRequest(inbox, {
      hubMessageId: 'msg-sig',
      requestId: 'sig-1',
      fromSeat: 'ceo',
      line: 'margin-floor',
      summary: 'ACME 20% off',
      deliverableSlug: 'acme-deal',
      status: 'open',
      createdAt: '2026-12-19T00:12:00.000Z',
    })

    const single = deriveFourBuckets({
      mode: 'single-host',
      self: undefined,
      pendingAttention: [],
      inbox,
    })
    expect(single.multiNodeActive).toBe(false)
    expect(single.actionableCount).toBe(0)
    expect(single.pendingQuestions).toEqual([])
    expect(single.dutyAnswered).toEqual([])
    expect(single.colleagueSuggestions).toEqual([])
    expect(single.signoffRequests).toEqual([])

    const multi = deriveFourBuckets({
      mode: 'multi-node',
      self: 'cfo',
      pendingAttention: [
        {
          kind: 'question',
          jumpTo: 'duty-live-g1',
          detail: 'Need CFO approval',
          at: 1000,
        },
      ],
      inbox,
    })
    expect(multi.multiNodeActive).toBe(true)
    expect(multi.pendingQuestions.map(item => item.dutySessionId)).toEqual(['duty-live-g1', 'duty-1-g1'])
    expect(multi.dutyAnswered.map(item => item.dutySessionId)).toEqual(['duty-2-g1'])
    expect(multi.colleagueSuggestions.map(item => item.suggestionId)).toEqual(['sug-chair', 'sug-reg'])
    expect(multi.signoffRequests.map(item => item.deliverableSlug)).toEqual(['acme-deal'])
    expect(multi.actionableCount).toBe(5)

    const roundTrip = parseCollaborationInbox(JSON.stringify(inbox))
    expect(roundTrip).toEqual(inbox)
  })
  it('BUG-775: escalation attention 进入待答桶并计入 actionableCount', () => {
    const view = deriveFourBuckets({
      mode: 'multi-node', self: 'ceo', inbox: EMPTY_COLLABORATION_INBOX,
      pendingAttention: [{ kind: 'escalation', jumpTo: 'esc-1', detail: 'Subagent needs a decision' }],
    })
    expect(view.pendingQuestions.map(item => item.dutySessionId)).toEqual(['esc-1'])
    expect(view.actionableCount).toBe(1)
  })

  it('BUG-779: 同一 dutySessionId 的两条 needs-owner consult 都保留在待答桶', () => {
    let inbox = EMPTY_COLLABORATION_INBOX
    for (const [consultId, summary] of [['c-old', 'OLD'], ['c-new', 'NEW']] as const) {
      inbox = upsertDutyAnsweredEntry(inbox, {
        consultId, dutySessionId: 'duty-shared-g1', fromSeat: 'ceo', threadKey: 't',
        promptSummary: summary, replySummary: 'r', status: 'needs-owner', updatedAt: '2026-12-19T00:00:00.000Z',
      })
    }
    const view = deriveFourBuckets({ mode: 'multi-node', self: 'ceo', pendingAttention: [], inbox })
    expect(view.pendingQuestions.map(item => item.consultId)).toEqual(['c-old', 'c-new'])
    expect(view.actionableCount).toBe(2)
  })

  it('BUG-795: 同一目标席位的多条 outbound suggestion 全部保留，不只最后一条', () => {
    const inbox = {
      ...EMPTY_COLLABORATION_INBOX,
      outboundSuggestions: [
        { suggestionId: 's1', toSeat: 'cfo', localRecordId: 'r1', expectation: 'first', chairmanPinned: false, status: 'adopted' as const, createdAt: 't1' },
        { suggestionId: 's2', toSeat: 'cfo', localRecordId: 'r2', expectation: 'second', chairmanPinned: false, status: 'sent' as const, createdAt: 't2' },
      ],
    }
    const view = deriveFourBuckets({ mode: 'multi-node', self: 'ceo', pendingAttention: [], inbox })
    expect(view.outboundBySeat.cfo?.map(item => item.suggestionId)).toEqual(['s1', 's2'])
  })

  it('BUG-781 / BUG-807: signoff receipt 仅更新出站 outboundSignoffs，不篡改入站 signoffRequests', () => {
    let inbox = upsertOutboundSignoff(EMPTY_COLLABORATION_INBOX, {
      requestId: 'req-1', toSeat: 'cfo', line: 'Margin', summary: 'Approve',
      deliverableSlug: 'deal-a', status: 'sent', createdAt: '2026-12-19T00:00:00.000Z',
    })
    inbox = upsertSignoffRequest(inbox, {
      hubMessageId: 'm-1', requestId: 'req-1', fromSeat: 'ceo', line: 'Margin', summary: 'Approve',
      deliverableSlug: 'deal-a', status: 'open', createdAt: '2026-12-19T00:00:00.000Z',
    })
    const next = applySignoffReceipt(inbox, {
      requestId: 'req-1', decision: 'allowed-once', fromSeat: 'cfo', role: 'cfo',
      signoffPath: '.dsh-company/deliverables/deal-a/signoffs/cfo.md', decidedAt: '2026-12-19T01:00:00.000Z',
    })
    expect(next.outboundSignoffs[0]).toMatchObject({ status: 'decided', decision: 'allowed-once' })
    expect(next.signoffRequests[0]).toMatchObject({ status: 'open' })
  })

  it('BUG-776: boundCollaborationInbox 截断文本并保证序列化字节低于读取预算', () => {
    const inbox = upsertIncomingSuggestion(EMPTY_COLLABORATION_INBOX, {
      hubMessageId: 'm-big', suggestionId: 's-big', fromSeat: 'cfo', expectation: 'E'.repeat(10_000),
      body: 'B'.repeat(2_000_000), chairmanPinned: false, localRecordId: 'r-big', status: 'open', createdAt: 't',
    })
    const bounded = boundCollaborationInbox(inbox)
    expect(Buffer.byteLength(JSON.stringify(bounded))).toBeLessThanOrEqual(COLLABORATION_INBOX_MAX_BYTES)
    expect(bounded.suggestions[0]?.body.length).toBeLessThanOrEqual(COLLABORATION_INBOX_TEXT_LIMIT)
    expect(bounded.suggestions[0]?.expectation.length).toBeLessThanOrEqual(COLLABORATION_INBOX_TEXT_LIMIT)
  })

  // 负例留证 2026-12-20：BUG-822 —— `boundCollaborationInbox` 每轮对全部 7 个桶同时 `.slice(1)`
  //   ⇒ 30 条大中文建议直接删光只有 1 条的 `signoffRequests` 和 `pendingOwnerAnswers`（红）。
  it('BUG-822：boundCollaborationInbox 仅裁最大桶，不连坐删光待签核与待投递答复小桶', () => {
    const big = '中'.repeat(4000)
    const snap = {
      ...EMPTY_COLLABORATION_INBOX,
      suggestions: Array.from({ length: 30 }, (_, i) => ({
        hubMessageId: `m${String(i)}`, suggestionId: `s${String(i)}`, fromSeat: 'cmo',
        expectation: big, body: big, work: big, chairmanPinned: false, localRecordId: `r${String(i)}`,
        status: i === 0 ? 'adopted' as const : 'open' as const, createdAt: '2026-12-20T00:00:00Z',
      })),
      signoffRequests: [{
        hubMessageId: 'sg1', requestId: 'r1', fromSeat: 'ceo', line: 'Margin', summary: 'Approve',
        status: 'open' as const, createdAt: '2026-12-20T00:00:00Z',
      }],
      pendingOwnerAnswers: [{
        hubMessageId: 'pa1', seq: 1, fromSeat: 'cfo', threadKey: 's1', text: 'yes',
        receivedAt: '2026-12-20T00:00:00Z',
      }],
    }
    const out = boundCollaborationInbox(snap)
    expect(Buffer.byteLength(JSON.stringify(out))).toBeLessThanOrEqual(COLLABORATION_INBOX_MAX_BYTES)
    expect(out.signoffRequests).toHaveLength(1)
    expect(out.pendingOwnerAnswers).toHaveLength(1)
    expect(out.suggestions.length).toBeLessThan(30)
  })
})


// 负例留证 2026-12-21：BUG-857 —— 跨席位同 requestId 可覆盖 open 签核并劫持回执；全局 FIFO 50 条可被垃圾刷爆。
describe('BUG-857：签核请求来源保护与按席位上限', () => {
  const entry = (fromSeat: string, requestId: string, hubMessageId: string, status: 'open' | 'decided' = 'open') => ({
    hubMessageId, requestId, fromSeat, line: 'Margin', summary: 'Approve', status,
    createdAt: '2026-12-21T00:00:00.000Z',
  })
  it('BUG-857：跨席位同 requestId 不能覆写，50 条他席垃圾不能驱逐合法 open', async () => {
    const { EMPTY_COLLABORATION_INBOX, upsertSignoffRequest } = await import('../../../packages/company-pack/src/lib/company/collaboration-inbox.ts')
    let inbox = upsertSignoffRequest(EMPTY_COLLABORATION_INBOX, entry('ceo', 'req-857', 'm-ceo'))
    inbox = upsertSignoffRequest(inbox, entry('vp-sales', 'req-857', 'm-sales'))
    expect(inbox.signoffRequests.filter(item => item.requestId === 'req-857')).toEqual([entry('ceo', 'req-857', 'm-ceo')])
    for (let i = 0; i < 60; i += 1) {
      inbox = upsertSignoffRequest(inbox, entry('vp-sales', `spam-${String(i)}`, `spam-msg-${String(i)}`, i % 2 === 0 ? 'open' : 'decided'))
    }
    expect(inbox.signoffRequests.some(item => item.requestId === 'req-857' && item.status === 'open')).toBe(true)
  })
})


// 负例留证 2026-12-21：BUG-845 —— Bucket1 重复 key、approval 压掉 needs-owner、targetSession 丢失。
describe('BUG-845：四桶唯一 key/needs-owner 保留/目标透传', () => {
  it('BUG-845：同文案两待办 key 不同，approval 不吞 needs-owner，targetSession 透传', () => {
    const buckets = deriveFourBuckets({
      mode: 'multi-node', self: 'cfo',
      pendingAttention: [
        { kind: 'approval', jumpTo: 'duty-cfo-1', detail: 'Sign margin', id: 'a1', targetSession: { parentSessionId: 'root', childSessionId: 'duty-cfo-1', mode: 'continuable' } },
        { kind: 'approval', jumpTo: 'duty-cfo-1', detail: 'Sign margin', id: 'a2' },
      ],
      inbox: {
        ...EMPTY_COLLABORATION_INBOX,
        dutyAnswered: [{ consultId: 'q1', dutySessionId: 'duty-cfo-1', threadKey: 't', fromSeat: 'ceo', promptSummary: 'Owner call', replySummary: '', status: 'needs-owner', updatedAt: '2026-12-21T00:00:00.000Z' }],
      },
    })
    expect(new Set(buckets.pendingQuestions.map(item => item.key)).size).toBe(buckets.pendingQuestions.length)
    expect(buckets.pendingQuestions.some(item => item.source === 'inbox')).toBe(true)
    expect(buckets.pendingQuestions.some(item => item.targetSession?.childSessionId === 'duty-cfo-1')).toBe(true)
  })
})

// 负例留证 2026-12-21：BUG-872 —— parseSignoffList 读回仍用全局 capRecent(50)，撤销按席位保留，别的席位 open 请求被静默删。
// 负例留证 2026-12-21：BUG-888 —— capSignoffRequests 的 decided.slice(-room) 在 room===0 时退化成 slice(0)，decided 永不淘汰。
describe('BUG-872/888：signoff 收件箱按席位保留与 slice(-0)', () => {
  const row = (i: number, status: 'open' | 'decided' = 'open', fromSeat = 'ceo') => ({
    hubMessageId: `m-${i}`, requestId: `r-${i}`, fromSeat, line: `line ${i}`, summary: `s ${i}`, status,
    createdAt: `2026-12-21T00:00:${String(i % 60).padStart(2, '0')}Z`,
    ...(status === 'decided' ? { decision: 'approved', signoffPath: `p-${i}`, decidedAt: '2026-12-21T00:01:00Z' } : {}),
  })
  it('BUG-872：50 条他席 open 后，读回仍保留本席更早的 open signoff 请求', () => {
    let inbox = upsertSignoffRequest(EMPTY_COLLABORATION_INBOX, {
      hubMessageId: 'm-ceo', requestId: 'req-ceo', fromSeat: 'ceo', line: 'margin', summary: 'ceo request',
      status: 'open', createdAt: '2026-12-21T00:00:00.000Z',
    })
    for (let i = 0; i < 50; i += 1) inbox = upsertSignoffRequest(inbox, row(i, 'open', 'vp-sales'))
    expect(inbox.signoffRequests.length).toBe(51)
    const round = parseCollaborationInbox(JSON.stringify(inbox))
    expect(round.signoffRequests.length).toBe(51)
    expect(round.signoffRequests.some(item => item.requestId === 'req-ceo')).toBe(true)
  })

  it('BUG-888：50 条 open 之后 decided 记录不再无界保留（slice(-0) 不取全量）', () => {
    let inbox = EMPTY_COLLABORATION_INBOX
    for (let i = 0; i < 50; i += 1) inbox = upsertSignoffRequest(inbox, row(i))
    for (let i = 50; i < 60; i += 1) inbox = upsertSignoffRequest(inbox, row(i, 'decided'))
    expect(inbox.signoffRequests.length).toBe(50)
    expect(inbox.signoffRequests.every(item => item.status === 'open')).toBe(true)
  })
})

// 负例留证 2026-12-21：BUG-882 —— outboundConsults 持久只留 50 条，重启后旧 consult 的 owner-answer 被当伪造通知永久丢弃。
describe('BUG-882：outboundConsults 上限与内存对齐', () => {
  it('BUG-882：60 条 outbound consult 后最早的仍在（cap ≥ 500）', () => {
    let inbox = EMPTY_COLLABORATION_INBOX
    for (let i = 0; i < 60; i += 1) {
      inbox = recordOutboundConsult(inbox, {
        consultId: `consult-${String(i)}`, toSeat: 'cfo', threadKey: `thread-${String(i)}`, createdAt: '2026-12-21T00:00:00.000Z',
      })
    }
    expect(inbox.outboundConsults?.some(item => item.consultId === 'consult-0')).toBe(true)
    const round = parseCollaborationInbox(JSON.stringify(inbox))
    expect(round.outboundConsults?.some(item => item.consultId === 'consult-0')).toBe(true)
  })
})

// 负例留证 2026-12-21：BUG-893 —— duty 失败回复（timeout/blocked/error/empty）仍写成 tier1-answered，HQ 显示成「分身代答」。
describe('BUG-893：duty 失败回复不冒充已答', () => {
  it('BUG-893：ok=false → failed；成功时按 needsOwner 分 tier1 / needs-owner', () => {
    expect(dutyAnsweredStatus({ ok: false, needsOwner: false })).toBe('failed')
    expect(dutyAnsweredStatus({ ok: false, needsOwner: true })).toBe('needs-owner')
    expect(dutyAnsweredStatus({ ok: true, needsOwner: false })).toBe('tier1-answered')
    expect(dutyAnsweredStatus({ ok: true, needsOwner: true })).toBe('needs-owner')
    const inbox = {
      ...EMPTY_COLLABORATION_INBOX,
      dutyAnswered: [{ consultId: 'c-1', dutySessionId: 'duty-x-g1', fromSeat: 'ceo', threadKey: 't', promptSummary: 'Q', replySummary: 'duty consult timed out', status: 'failed' as const, updatedAt: 't' }],
    }
    const round = parseCollaborationInbox(JSON.stringify(inbox))
    expect(round.dutyAnswered[0]?.status).toBe('failed')
    const view = deriveFourBuckets({ mode: 'multi-node', self: 'cfo', pendingAttention: [], inbox: round })
    expect(view.dutyAnswered.some(item => item.status === 'failed')).toBe(true)
  })
})

// 负例留证 2026-12-21：BUG-903 —— boundCollaborationInbox 的字节预算漏 seenNoticeIds/outboundConsults。
describe('BUG-903：字节预算覆盖 seenNoticeIds', () => {
  it('BUG-903：大 seenNoticeIds 被驱逐到 ≤ 1MB', () => {
    let inbox = EMPTY_COLLABORATION_INBOX
    for (let i = 0; i < 300; i += 1) {
      inbox = advanceNoticeSeq(inbox, i + 1, `${'n'.repeat(4000)}${String(i).padStart(4, '0')}`)
    }
    const after = boundCollaborationInbox(inbox)
    expect(JSON.stringify(after).length).toBeLessThanOrEqual(COLLABORATION_INBOX_MAX_BYTES)
  })
})

// 负例留证 2026-12-21：BUG-904 —— 同 duty ≥2 needs-owner + 1 attention question → 三行重复、actionableCount 多算。
describe('BUG-904：同 duty 的 needs-owner 与 live question 去重', () => {
  it('BUG-904：同 duty 2 条 needs-owner + 1 question → pendingQuestions 1 条、actionableCount 1', () => {
    const inbox = { ...EMPTY_COLLABORATION_INBOX, dutyAnswered: [
      { consultId: 'c1', toSeat: 'ceo', line: 'x', promptSummary: 'p1', replySummary: 'r1', status: 'needs-owner' as const, createdAt: '2026-12-21T00:00:00Z', fromSeat: 'cto', dutySessionId: 'duty-1', threadKey: 't1', updatedAt: 't' },
      { consultId: 'c2', toSeat: 'ceo', line: 'x', promptSummary: 'p2', replySummary: 'r2', status: 'needs-owner' as const, createdAt: '2026-12-21T00:00:01Z', fromSeat: 'cfo', dutySessionId: 'duty-1', threadKey: 't2', updatedAt: 't' },
    ] }
    const view = deriveFourBuckets({ mode: 'multi-node', self: 'ceo', pendingAttention: [{ kind: 'question', jumpTo: 'duty-1', detail: 'waiting', id: 'q1' }], inbox })
    expect(view.pendingQuestions).toHaveLength(1)
    expect(view.actionableCount).toBe(1)
  })
})

// 负例留证 2026-12-22：BUG-971 —— failed 未归终态致驱逐误删 needs-owner，坏 lastNoticeSeq 折 0，sort 不反对称。
describe('BUG-971：failed 归入终态、非法水位 fail-closed 与 sort 反对称', () => {
  it('BUG-971：非法 lastNoticeSeq 返回 ok:false；超 1MB 优先驱逐 failed 保留 needs-owner', () => {
    expect(parseCollaborationInboxResult(JSON.stringify({ v: 1, lastNoticeSeq: '10' }))).toEqual({
      ok: false, reason: 'bad-last-notice-seq',
    })
    expect(parseCollaborationInboxResult(JSON.stringify({ v: 1, lastNoticeSeq: -1 }))).toEqual({
      ok: false, reason: 'bad-last-notice-seq',
    })
    const big = 'x'.repeat(3900)
    const dutyAnswered = [
      ...Array.from({ length: 280 }, (_, i) => ({
        consultId: `f-${i}`, dutySessionId: `df-${i}`, fromSeat: 'cto', threadKey: `tf-${i}`,
        promptSummary: big, replySummary: 'err', status: 'failed' as const, updatedAt: '2026-12-22T00:00:00Z',
      })),
      {
        consultId: 'live-needs', dutySessionId: 'dlive', fromSeat: 'cfo', threadKey: 'tlive',
        promptSummary: 'NEED OWNER', replySummary: 'wait', status: 'needs-owner' as const, updatedAt: '2026-12-22T00:00:00Z',
      },
    ]
    const bounded = boundCollaborationInbox({ ...EMPTY_COLLABORATION_INBOX, dutyAnswered })
    expect(bounded.dutyAnswered.some(row => row.consultId === 'live-needs')).toBe(true)
    expect(bounded.dutyAnswered.filter(row => row.status === 'failed').length).toBeLessThan(280)

    const view = deriveFourBuckets({
      mode: 'multi-node',
      self: 'ceo',
      pendingAttention: [],
      inbox: {
        ...EMPTY_COLLABORATION_INBOX,
        suggestions: [
          { hubMessageId: 'm1', suggestionId: 's1', fromSeat: 'cfo', expectation: 'e', body: 'b', chairmanPinned: false, localRecordId: 'r1', status: 'adopted', createdAt: '2026-12-22T00:00:00Z' },
          { hubMessageId: 'm2', suggestionId: 's2', fromSeat: 'coo', expectation: 'e', body: 'b', chairmanPinned: false, localRecordId: 'r2', status: 'rejected', createdAt: '2026-12-22T00:00:01Z' },
        ],
      },
    })
    expect(view.colleagueSuggestions.map(s => s.suggestionId)).toEqual(['s2', 's1'])
  })
})

// 负例留证 2026-12-22：BUG-975 —— pendingOwnerAnswers 套用 capRecent(50) 在水位推进后永久丢弃未投递答复。
describe('BUG-975：pendingOwnerAnswers 不被 50 条上限静默丢弃', () => {
  it('BUG-975：连续入队 51 条未投递 owner-answer 时第 1 条仍保留', () => {
    let inbox = EMPTY_COLLABORATION_INBOX
    for (let i = 1; i <= 51; i += 1) {
      inbox = queuePendingOwnerAnswer(inbox, {
        hubMessageId: `pa-${i}`, seq: i, fromSeat: 'cfo', threadKey: 'ceo-root',
        text: `ans-${i}`, consultId: `c-${i}`, receivedAt: '2026-12-22T00:00:00Z',
      })
    }
    expect(inbox.pendingOwnerAnswers).toHaveLength(51)
    expect(inbox.pendingOwnerAnswers.some(item => item.hubMessageId === 'pa-1')).toBe(true)
    expect(inbox.pendingOwnerAnswers.some(item => item.hubMessageId === 'pa-51')).toBe(true)
  })
})

// 负例留证 2026-12-23：BUG-1001 —— boundCollaborationInbox 按最大字节桶选目标，无视其他桶的已结条目而驱逐未投递 pendingOwnerAnswers。
describe('BUG-1001：boundCollaborationInbox 全局优先驱逐已结条目', () => {
  it('BUG-1001：200 条未投递 pendingOwnerAnswers 与 180 条已结 suggestions 超 1MB 时，保留全部 200 条人类答复并先驱逐已结建议', () => {
    const t = 'x'.repeat(3000)
    const pendingOwnerAnswers = Array.from({ length: 200 }, (_, i) => ({
      hubMessageId: `n-${i}`, seq: i + 1, fromSeat: 'cmo', threadKey: 's1',
      text: t, consultId: `c-${i}`, receivedAt: '2026-12-22T00:00:00Z',
    }))
    const suggestions = Array.from({ length: 180 }, (_, i) => ({
      hubMessageId: `sm-${i}`, suggestionId: `s-${i}`, fromSeat: 'cmo', expectation: 'e',
      body: t, chairmanPinned: false, localRecordId: `r-${i}`, status: 'adopted' as const,
      createdAt: '2026-12-22T00:00:00Z',
    }))
    const bounded = boundCollaborationInbox({
      ...EMPTY_COLLABORATION_INBOX,
      lastNoticeSeq: 50,
      pendingOwnerAnswers,
      suggestions,
    })
    expect(bounded.pendingOwnerAnswers).toHaveLength(200)
    expect(bounded.suggestions.length).toBeLessThan(180)
  })
})
