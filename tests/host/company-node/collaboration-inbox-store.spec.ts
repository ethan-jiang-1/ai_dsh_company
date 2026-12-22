// 负例留证 2026-12-19：若把 suggestion/signoff-request/duty-correction/receipt 错误投递给 agent.followup，
// 或重启重复消费同一个 hubMessageId，下列断言即红。
// 负例留证 2026-12-20：BUG-777（seq 回退后新通知被跳过）、BUG-778（离线 owner-answer 永久丢）、
// BUG-793（损坏 inbox 归零水位后旧 owner-answer 重放）。
/**
 * 证明什么：结构化 Hub notice 按子类型分流——仅 `owner-answer` 投递给存活父会话；
 * `suggestion` 落本节点 `open` 培养记录 + 桶 3（幂等去重、零模型唤醒）；
 * `signoff-request` / `signoff-receipt` / `suggestion-receipt` / `duty-correction` 仅更新持久化
 * `.dsh-company/collaboration-inbox.json` 并推进 `lastNoticeSeq`（零模型唤醒、零 Hub /ack）。
 * 不证明什么：浏览器四桶 UI 渲染（见 `tests/client/ux/company-hq.spec.ts`）。
 */
import { chmodSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  readCollaborationInbox,
  updateCollaborationInbox,
  writeCollaborationInbox,
} from '../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { deliverPendingOwnerAnswers, routeIncomingHubNotice } from '../../../packages/company-pack/src/host/company-node/notice-router.ts'
import {
  EMPTY_COLLABORATION_INBOX,
  encodeHubNoticePayload,
  upsertOutboundSuggestion,
} from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'
import { nodeCultivationStorage } from '../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts'
import type { HubMessageView } from '../../../packages/company-pack/src/host/hub/hub-store.ts'

const roots: string[] = []
afterEach(() => {
  while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true })
})

function msg(seq: number, id: string, fromSeat: string, toSeat: string, threadKey: string, body: string): HubMessageView {
  return {
    id,
    seq,
    fromSeat,
    toSeat,
    threadKey,
    kind: 'notice',
    state: 'sent',
    body,
    createdAt: 1000,
    updatedAt: 1000,
  }
}

describe('2B-2 collaboration inbox store & notice router', () => {
  it('routes non-owner-answer notices without waking requester sessions and deduplicates on replay', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'dsh-notice-router-'))
    roots.push(workspace)
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    const deliverOwnerAnswer = vi.fn()

    updateCollaborationInbox(workspace, cur => upsertOutboundSuggestion(cur, {
      suggestionId: 'out-1',
      toSeat: 'cmo',
      localRecordId: 'rec-out-1',
      expectation: 'Check CTR',
      chairmanPinned: true,
      status: 'sent',
      createdAt: '2026-12-19T00:00:00.000Z',
    }))

    const sugMsg = msg(
      10,
      'notice_sug_1',
      'ceo',
      'cfo',
      'sug-1',
      encodeHubNoticePayload({
        kind: 'suggestion',
        suggestionId: 'sug-1',
        expectation: 'State gross margin assumptions',
        body: 'Always list assumptions',
        chairmanPinned: true,
      }),
    )
    routeIncomingHubNotice({ workspace, self: 'cfo', message: sugMsg, deliverOwnerAnswer })
    routeIncomingHubNotice({ workspace, self: 'cfo', message: sugMsg, deliverOwnerAnswer })

    const sigMsg = msg(
      11,
      'notice_sig_1',
      'ceo',
      'cfo',
      'motion-alpha',
      encodeHubNoticePayload({
        kind: 'signoff-request',
        requestId: 'req-1',
        line: 'margin-floor',
        summary: 'ACME 20% off',
        deliverableSlug: 'motion-alpha',
        requesterSessionId: 'ceo-s1',
      }),
    )
    routeIncomingHubNotice({ workspace, self: 'cfo', message: sigMsg, deliverOwnerAnswer })

    const receiptMsg = msg(
      12,
      'notice_rcpt_1',
      'cmo',
      'cfo',
      'out-1',
      encodeHubNoticePayload({
        kind: 'suggestion-receipt',
        suggestionId: 'out-1',
        outcome: 'adopted',
        methodSlug: 'ctr-check',
        decidedAt: '2026-12-19T01:00:00.000Z',
      }),
    )
    routeIncomingHubNotice({ workspace, self: 'cfo', message: receiptMsg, deliverOwnerAnswer })

    const corrMsg = msg(
      13,
      'notice_corr_1',
      'cmo',
      'cfo',
      'ceo-s1',
      encodeHubNoticePayload({
        kind: 'duty-correction',
        consultId: 'consult-9',
        dutySessionId: 'duty-9-g1',
        text: 'Use updated floor instead',
      }),
    )
    routeIncomingHubNotice({ workspace, self: 'cfo', message: corrMsg, deliverOwnerAnswer })

    expect(deliverOwnerAnswer).not.toHaveBeenCalled()

    const inbox = readCollaborationInbox(workspace)
    expect(inbox.lastNoticeSeq).toBe(13)
    expect(inbox.suggestions).toHaveLength(1)
    expect(inbox.suggestions[0]?.chairmanPinned).toBe(true)
    const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
    const loaded = nodeCultivationStorage.loadRecords(recordsDir)
    expect(loaded.records).toHaveLength(1)

    // P5 regression: malformed prefixed envelope advances seq without waking model; replaying seq<=lastNoticeSeq is a no-op.
    const badPrefixed = msg(14, 'notice_bad', 'ceo', 'cfo', 'ceo-s1', 'dsh-notice:v1:{"kind":"future"}')
    routeIncomingHubNotice({ workspace, self: 'cfo', message: badPrefixed, deliverOwnerAnswer })
    routeIncomingHubNotice({ workspace, self: 'cfo', message: sugMsg, deliverOwnerAnswer })
    const replayedOwner = msg(10, 'notice_old_owner', 'ceo', 'cfo', 'ceo-s1', encodeHubNoticePayload({
      kind: 'owner-answer', text: 'old answer', consultId: 'c-old',
    }))
    routeIncomingHubNotice({ workspace, self: 'cfo', message: replayedOwner, deliverOwnerAnswer })
    // BUG-777: seq 回退不再是“已处理”的证据——同一个 ID 才去重，未见过的新 ID 即使 seq 小也照常交付。
    expect(deliverOwnerAnswer).toHaveBeenCalledTimes(1)
    expect(readCollaborationInbox(workspace).lastNoticeSeq).toBe(14)
    expect(nodeCultivationStorage.loadRecords(recordsDir).records).toHaveLength(1)
    expect(loaded.records).toHaveLength(1)
    expect(loaded.records[0]?.kind).toBe('suggestion')
    expect(loaded.records[0]?.targetRole).toBe('cfo')
    expect(loaded.records[0]?.proposerRole).toBe('ceo')
    expect(inbox.signoffRequests).toHaveLength(1)
    expect(inbox.outboundSuggestions[0]?.status).toBe('adopted')
    expect(inbox.outboundSuggestions[0]?.methodSlug).toBe('ctr-check')
    expect(inbox.corrections).toHaveLength(1)

    const ownerMsg = msg(15, 'notice_owner_1', 'cfo', 'ceo', 'ceo-s1', encodeHubNoticePayload({
      kind: 'owner-answer', text: '[cfo duty follow-up - owner answered]\nCONFIRMED', consultId: 'c-1',
    }))
    routeIncomingHubNotice({ workspace, self: 'ceo', message: ownerMsg, deliverOwnerAnswer })
    expect(deliverOwnerAnswer).toHaveBeenCalledTimes(2)
    expect(readCollaborationInbox(workspace).lastNoticeSeq).toBe(15)
  })

  it('edge branches: empty workspace no-ops, suggestion dedup by hash/id, optional fields and receipt matching', () => {
    expect(readCollaborationInbox('').dutyAnswered).toEqual([])
    writeCollaborationInbox('', readCollaborationInbox(''))

    const workspace = mkdtempSync(join(tmpdir(), 'dsh-notice-router-branches-'))
    roots.push(workspace)
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    const deliverOwnerAnswer = vi.fn()

    routeIncomingHubNotice({
      workspace: '',
      self: 'cfo',
      message: msg(1, 'n-empty', 'ceo', 'cfo', 't', encodeHubNoticePayload({
        kind: 'suggestion', suggestionId: 's-empty', expectation: 'x', body: 'y',
      })),
      deliverOwnerAnswer,
    })
    expect(deliverOwnerAnswer).not.toHaveBeenCalled()

    routeIncomingHubNotice({
      workspace,
      self: 'cfo',
      message: msg(1, 'n-sug-1', 'ceo', 'cfo', 't', encodeHubNoticePayload({
        kind: 'suggestion', suggestionId: 'sug-1', expectation: 'A', body: 'B', work: 'Q4',
      })),
      deliverOwnerAnswer,
    })
    routeIncomingHubNotice({
      workspace,
      self: 'cfo',
      message: msg(2, 'n-sug-1b', 'ceo', 'cfo', 't', encodeHubNoticePayload({
        kind: 'suggestion', suggestionId: 'sug-1', expectation: 'A', body: 'B',
      })),
      deliverOwnerAnswer,
    })
    expect(readCollaborationInbox(workspace).suggestions).toHaveLength(1)
    expect(readCollaborationInbox(workspace).suggestions[0]?.work).toBe('Q4')

    routeIncomingHubNotice({
      workspace,
      self: 'cfo',
      message: msg(3, 'n-sign-1', 'ceo', 'cfo', 'signoff:r1', encodeHubNoticePayload({
        kind: 'signoff-request', requestId: 'r1', line: 'Margin', summary: 'ok',
        detail: 'detail', deliverableSlug: 'alpha', requesterSessionId: 'ceo-s1',
      })),
      deliverOwnerAnswer,
    })
    routeIncomingHubNotice({
      workspace,
      self: 'cfo',
      message: msg(4, 'n-sign-2', 'ceo', 'cfo', 'signoff:r2', encodeHubNoticePayload({
        kind: 'signoff-request', requestId: 'r2', line: 'Margin', summary: 'ok2',
      })),
      deliverOwnerAnswer,
    })
    routeIncomingHubNotice({
      workspace,
      self: 'cfo',
      message: msg(5, 'n-rcpt-1', 'cfo', 'ceo', 'signoff:r1', encodeHubNoticePayload({
        kind: 'signoff-receipt', requestId: 'r1', role: 'cfo', decision: 'allowed-once',
        path: '.dsh-company/deliverables/alpha/signoffs/cfo.md', decidedAt: '2026-12-19T00:00:00.000Z',
      })),
      deliverOwnerAnswer,
    })
    routeIncomingHubNotice({
      workspace,
      self: 'cfo',
      message: msg(6, 'n-rcpt-2', 'cfo', 'ceo', 'signoff:r2', encodeHubNoticePayload({
        kind: 'signoff-receipt', requestId: 'other', role: 'cfo', decision: 'allowed-once',
        path: 'p', decidedAt: '2026-12-19T00:00:00.000Z',
      })),
      deliverOwnerAnswer,
    })
    routeIncomingHubNotice({
      workspace,
      self: 'cfo',
      message: msg(7, 'n-rcpt-3', 'cfo', 'ceo', 'signoff:r2', encodeHubNoticePayload({
        kind: 'signoff-receipt', role: 'cfo', decision: 'allowed-once', path: 'p', decidedAt: '2026-12-19T00:00:00.000Z',
      })),
      deliverOwnerAnswer,
    })
    const inbox = readCollaborationInbox(workspace)
    // BUG-807：signoff-receipt 不得远程关闭入站 signoffRequests。
    expect(inbox.signoffRequests.find(r => r.requestId === 'r1')?.status).toBe('open')
    expect(inbox.signoffRequests.find(r => r.requestId === 'r2')?.status).toBe('open')
    expect(inbox.lastNoticeSeq).toBe(7)

    routeIncomingHubNotice({
      workspace,
      self: 'cfo',
      message: msg(8, 'n-cor-1', 'ceo', 'cfo', 't', encodeHubNoticePayload({
        kind: 'duty-correction', dutySessionId: 'duty-x-g1', text: 'fix',
      })),
      deliverOwnerAnswer,
    })
    routeIncomingHubNotice({
      workspace,
      self: 'cfo',
      message: msg(9, 'n-sug-1', 'ceo', 'cfo', 't', encodeHubNoticePayload({
        kind: 'suggestion', suggestionId: 'sug-other', expectation: 'A', body: 'B',
      })),
      deliverOwnerAnswer,
    })
    expect(readCollaborationInbox(workspace).corrections).toHaveLength(1)
    expect(readCollaborationInbox(workspace).suggestions).toHaveLength(1)
    expect(deliverOwnerAnswer).not.toHaveBeenCalled()
  })
  it('BUG-777: Hub 序号回退后未约定的 notice ID 仍被处理，不因旧 lastNoticeSeq 跳过', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'dsh-notice-epoch-'))
    roots.push(workspace)
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    writeCollaborationInbox(workspace, { ...EMPTY_COLLABORATION_INBOX, lastNoticeSeq: 500 })
    const deliverOwnerAnswer = vi.fn()
    routeIncomingHubNotice({
      workspace, self: 'ceo', deliverOwnerAnswer,
      message: msg(1, 'notice_after_epoch', 'cfo', 'ceo', 't', encodeHubNoticePayload({
        kind: 'signoff-request', requestId: 'r-epoch', line: 'Margin', summary: 'Approve',
      })),
    })
    const inbox = readCollaborationInbox(workspace)
    expect(inbox.signoffRequests.map(item => item.requestId)).toEqual(['r-epoch'])
    expect(inbox.seenNoticeIds).toContain('notice_after_epoch')
  })

  it('BUG-778: owner-answer 投递失败会持久化，恢复后 deliverPendingOwnerAnswers 补投', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'dsh-notice-pending-owner-'))
    roots.push(workspace)
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    const deliverOwnerAnswer = vi.fn().mockReturnValue(false)
    const message = msg(7, 'notice_owner_pending', 'cfo', 'ceo', 'offline-root', encodeHubNoticePayload({
      kind: 'owner-answer', text: 'the owner answer', consultId: 'c-1',
    }))
    expect(routeIncomingHubNotice({ workspace, self: 'ceo', message, deliverOwnerAnswer })).toBe(true)
    expect(readCollaborationInbox(workspace).pendingOwnerAnswers).toHaveLength(1)
    expect(readCollaborationInbox(workspace).lastNoticeSeq).toBe(7)
    const retry = vi.fn().mockReturnValue(true)
    expect(deliverPendingOwnerAnswers({ workspace, deliverOwnerAnswer: retry })).toBe(1)
    expect(retry).toHaveBeenCalledTimes(1)
    expect(retry.mock.calls[0]?.[1]).toBe('the owner answer')
    expect(readCollaborationInbox(workspace).pendingOwnerAnswers).toEqual([])
  })

  it('BUG-793: 损坏 inbox 返回 false 且不处理/不覆盖坏文件，修复后才恢复', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'dsh-notice-corrupt-'))
    roots.push(workspace)
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    const file = join(workspace, '.dsh-company/collaboration-inbox.json')
    writeFileSync(file, '{broken')
    const deliverOwnerAnswer = vi.fn()
    const message = msg(5, 'notice_after_corrupt', 'cfo', 'ceo', 'ceo-root', 'OLD ANSWER')
    expect(routeIncomingHubNotice({ workspace, self: 'ceo', message, deliverOwnerAnswer })).toBe(false)
    expect(deliverOwnerAnswer).not.toHaveBeenCalled()
    expect(readFileSync(file, 'utf8')).toBe('{broken')
    writeCollaborationInbox(workspace, { ...EMPTY_COLLABORATION_INBOX, lastNoticeSeq: 5, seenNoticeIds: ['notice_after_corrupt'] })
    expect(routeIncomingHubNotice({ workspace, self: 'ceo', message, deliverOwnerAnswer })).toBe(true)
    expect(deliverOwnerAnswer).not.toHaveBeenCalled()
  })

  it('BUG-777: legacy inbox without Hub instance identity treats seq1 as new epoch', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'dsh-notice-legacy-epoch-'))
    roots.push(workspace)
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    writeFileSync(join(workspace, '.dsh-company/collaboration-inbox.json'), JSON.stringify({
      v: 1, lastNoticeSeq: 500, dutyAnswered: [], suggestions: [], outboundSuggestions: [],
      signoffRequests: [], outboundSignoffs: [], corrections: [],
    }))
    routeIncomingHubNotice({
      workspace, self: 'ceo', deliverOwnerAnswer: vi.fn(),
      message: {
        ...msg(1, 'notice_legacy_epoch_new', 'cfo', 'ceo', 't', encodeHubNoticePayload({
          kind: 'signoff-request', requestId: 'r-legacy-epoch', line: 'Margin', summary: 'Approve',
        })),
        hubInstanceId: 'hub-a',
      },
    })
    const inbox = readCollaborationInbox(workspace)
    expect(inbox.signoffRequests.map(item => item.requestId)).toEqual(['r-legacy-epoch'])
    expect(inbox.hubInstanceId).toBe('hub-a')
    expect(inbox.seenNoticeIds).toContain('notice_legacy_epoch_new')
  })

  it('BUG-777: Hub instance change resets seen IDs even when the new Hub reaches the old watermark seq', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'dsh-notice-instance-change-'))
    roots.push(workspace)
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    writeCollaborationInbox(workspace, {
      ...EMPTY_COLLABORATION_INBOX,
      hubInstanceId: 'hub-a',
      lastNoticeSeq: 3,
      seenNoticeIds: ['old-notice'],
    })
    routeIncomingHubNotice({
      workspace, self: 'ceo', deliverOwnerAnswer: vi.fn(),
      message: { ...msg(2, 'old-notice', 'cfo', 'ceo', 't', 'OLD'), hubInstanceId: 'hub-a' },
    })
    expect(readCollaborationInbox(workspace).signoffRequests).toEqual([])
    routeIncomingHubNotice({
      workspace, self: 'ceo', deliverOwnerAnswer: vi.fn(),
      message: {
        ...msg(3, 'notice_new_epoch_3', 'cfo', 'ceo', 't', encodeHubNoticePayload({
          kind: 'signoff-request', requestId: 'r-new-epoch-3', line: 'Margin', summary: 'Approve',
        })),
        hubInstanceId: 'hub-b',
      },
    })
    const inbox = readCollaborationInbox(workspace)
    expect(inbox.signoffRequests.map(item => item.requestId)).toEqual(['r-new-epoch-3'])
    expect(inbox.hubInstanceId).toBe('hub-b')
    expect(inbox.seenNoticeIds).toEqual(['notice_new_epoch_3'])
  })

  it('BUG-777: first notice in a brand-new workspace records hubInstanceId and is not replayed after restart', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'dsh-notice-new-epoch-'))
    roots.push(workspace)
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    const deliverOwnerAnswer = vi.fn()
    const message = {
      ...msg(1, 'notice_new_workspace_owner', 'cfo', 'ceo', 't', encodeHubNoticePayload({
        kind: 'owner-answer', text: 'HELLO', consultId: 'c-1',
      })),
      hubInstanceId: 'hub-a',
    }
    routeIncomingHubNotice({ workspace, self: 'ceo', message, deliverOwnerAnswer })
    expect(readCollaborationInbox(workspace).hubInstanceId).toBe('hub-a')
    expect(deliverOwnerAnswer).toHaveBeenCalledTimes(1)
    // Simulate a host/worker restart re-listing the same message from cursor 0.
    routeIncomingHubNotice({ workspace, self: 'ceo', message, deliverOwnerAnswer })
    expect(deliverOwnerAnswer).toHaveBeenCalledTimes(1)
    expect(readCollaborationInbox(workspace).seenNoticeIds).toEqual(['notice_new_workspace_owner'])
  })

  // 负例留证 2026-12-20：BUG-819 —— `updateCollaborationInbox` 把损坏/高版本/软链收件箱静默折成空快照覆写（红）。
  it('BUG-819：collaboration-inbox.json 损坏或 v2 时 updateCollaborationInbox 拒写且保留原字节', async () => {
    const { readFileSync, writeFileSync } = await import('node:fs')
    const { updateCollaborationInbox, readCollaborationInboxState } = await import('../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts')
    const workspace = mkdtempSync(join(tmpdir(), 'dsh-inbox-corrupt-'))
    roots.push(workspace)
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    const file = join(workspace, '.dsh-company/collaboration-inbox.json')
    const broken = '{"v":2,"corrupt'
    writeFileSync(file, broken)
    expect(() => updateCollaborationInbox(workspace, cur => ({ ...cur, lastNoticeSeq: 0 }))).toThrow()
    expect(readFileSync(file, 'utf8')).toBe(broken)
    expect(readCollaborationInboxState(workspace).kind).toBe('invalid')
  })

  // 负例留证 2026-12-20：BUG-810 —— 同 `hubInstanceId` 下超 2,000 条通知后重启会全量雪崩重放（红）。
  it('BUG-810：同 hubInstanceId 下 seq <= lastNoticeSeq 不因 2000 窗口滑出而重放', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'dsh-notice-2001-'))
    roots.push(workspace)
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    writeCollaborationInbox(workspace, {
      ...EMPTY_COLLABORATION_INBOX,
      hubInstanceId: 'hub-a',
      lastNoticeSeq: 2001,
      seenNoticeIds: Array.from({ length: 2000 }, (_, idx) => `n-${String(idx + 2)}`),
    })
    const deliverOwnerAnswer = vi.fn()
    routeIncomingHubNotice({
      workspace, self: 'ceo', deliverOwnerAnswer,
      message: {
        ...msg(1, 'n-1', 'cfo', 'ceo', 't', encodeHubNoticePayload({ kind: 'owner-answer', text: 'OLD', consultId: 'c1' })),
        hubInstanceId: 'hub-a',
      },
    })
    expect(deliverOwnerAnswer).not.toHaveBeenCalled()
  })

  // 负例留证 2026-12-20：BUG-822 —— `deliverPendingOwnerAnswers` 后条抛错导致前条未剔除并每 3s 重复唤醒（红）。
  it('BUG-822：deliverPendingOwnerAnswers 单条异常不连坐，已投递项即刻剔除且超 TTL 清理', async () => {
    const { deliverPendingOwnerAnswers } = await import('../../../packages/company-pack/src/host/company-node/notice-router.ts')
    const workspace = mkdtempSync(join(tmpdir(), 'dsh-pending-822-'))
    roots.push(workspace)
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    const nowMs = Date.parse('2026-12-20T00:00:00.000Z')
    writeCollaborationInbox(workspace, {
      ...EMPTY_COLLABORATION_INBOX,
      pendingOwnerAnswers: [
        { hubMessageId: 'pa-expired', seq: 1, fromSeat: 'cfo', threadKey: 's0', text: 'OLD', receivedAt: '2026-12-01T00:00:00.000Z' },
        { hubMessageId: 'pa-a', seq: 2, fromSeat: 'cfo', threadKey: 'sA', text: 'A', receivedAt: '2026-12-19T23:00:00.000Z' },
        { hubMessageId: 'pa-b', seq: 3, fromSeat: 'cfo', threadKey: 'sB', text: 'B', receivedAt: '2026-12-19T23:00:00.000Z' },
      ],
    })
    const calls: string[] = []
    deliverPendingOwnerAnswers({
      workspace,
      nowMs,
      deliverOwnerAnswer: (message) => {
        calls.push(message.id)
        if (message.id === 'pa-b') throw new Error('boom')
        return true
      },
    })
    expect(calls).toEqual(['pa-a', 'pa-b'])
    expect(readCollaborationInbox(workspace).pendingOwnerAnswers.map(x => x.hubMessageId)).toEqual(['pa-b'])
    const calls2: string[] = []
    deliverPendingOwnerAnswers({
      workspace,
      nowMs,
      deliverOwnerAnswer: (message) => { calls2.push(message.id); return true },
    })
    expect(calls2).toEqual(['pa-b'])
    expect(readCollaborationInbox(workspace).pendingOwnerAnswers).toEqual([])
  })

  // 负例留证 2026-12-20：BUG-807 —— `routeIncomingHubNotice` 未校验 `fromSeat`、`chairmanPinned` 信任非 CEO、
  //   `applySignoffReceipt` 改写入站 `signoffRequests`、纯文本被当作 `owner-answer`（红）。
  it('BUG-807：拒绝跨席位伪造签核回执、非 CEO 置顶、纯文本无端唤醒与 duty-* 目标', () => {
    const cfoWs = mkdtempSync(join(tmpdir(), 'dsh-forged-807-'))
    roots.push(cfoWs)
    mkdirSync(join(cfoWs, '.dsh-company'), { recursive: true })
    writeCollaborationInbox(cfoWs, {
      ...EMPTY_COLLABORATION_INBOX,
      signoffRequests: [{
        hubMessageId: 'm-orig', requestId: 'req-99', fromSeat: 'ceo', line: 'Margin', summary: 'Approve 50%',
        status: 'open', createdAt: '2026-12-20T00:00:00Z', deliverableSlug: '2026-deal',
      }],
      outboundSignoffs: [{
        requestId: 'out-1', toSeat: 'cfo', line: 'Margin', summary: 'Wait CFO',
        status: 'sent', createdAt: '2026-12-20T00:00:00Z', deliverableSlug: '2026-deal',
      }],
      outboundSuggestions: [{
        suggestionId: 'os-1', toSeat: 'cfo', localRecordId: 'r1', expectation: 'e', chairmanPinned: false,
        status: 'sent', createdAt: '2026-12-20T00:00:00Z',
      }],
    })
    const deliverOwnerAnswer = vi.fn(() => true)
    // ceo 伪造 signoff-receipt 企图关闭 cfo 本地待签核
    routeIncomingHubNotice({
      workspace: cfoWs, self: 'cfo', deliverOwnerAnswer,
      message: msg(1, 'm-forge-in', 'ceo', 'cfo', 't1', encodeHubNoticePayload({
        kind: 'signoff-receipt', requestId: 'req-99', role: 'cfo', decision: 'allowed-once',
        path: '.dsh-company/deliverables/2026-deal/signoffs/cfo.md', decidedAt: '2026-12-20T00:01:00Z',
      })),
    })
    // cmo 伪造 cfo 的出站签核与建议回执
    routeIncomingHubNotice({
      workspace: cfoWs, self: 'ceo', deliverOwnerAnswer,
      message: msg(2, 'm-forge-out-s', 'cmo', 'ceo', 't1', encodeHubNoticePayload({
        kind: 'signoff-receipt', requestId: 'out-1', role: 'cfo', decision: 'allowed-once',
        path: '.dsh-company/deliverables/2026-deal/signoffs/cfo.md', decidedAt: '2026-12-20T00:01:00Z',
      })),
    })
    routeIncomingHubNotice({
      workspace: cfoWs, self: 'ceo', deliverOwnerAnswer,
      message: msg(3, 'm-forge-out-g', 'cmo', 'ceo', 't1', encodeHubNoticePayload({
        kind: 'suggestion-receipt', suggestionId: 'os-1', outcome: 'adopted', decidedAt: '2026-12-20T00:01:00Z',
      })),
    })
    // cmo 伪造董事长置顶
    routeIncomingHubNotice({
      workspace: cfoWs, self: 'cfo', deliverOwnerAnswer,
      message: msg(4, 'm-pin', 'cmo', 'cfo', 't1', encodeHubNoticePayload({
        kind: 'suggestion', suggestionId: 's-pin', expectation: 'y', body: 'z', chairmanPinned: true,
      })),
    })
    // 纯文本与 duty-* 目标 / 无 consultId 的 owner-answer 不得唤醒会话
    routeIncomingHubNotice({
      workspace: cfoWs, self: 'cfo', deliverOwnerAnswer,
      message: msg(5, 'm-plain', 'cmo', 'cfo', 'victim-session', 'WAKE UP INJECTED'),
    })
    routeIncomingHubNotice({
      workspace: cfoWs, self: 'cfo', deliverOwnerAnswer,
      message: msg(6, 'm-duty', 'cmo', 'cfo', 'duty-abc-g1', encodeHubNoticePayload({
        kind: 'owner-answer', text: 'HIJACK', consultId: 'c1',
      })),
    })
    routeIncomingHubNotice({
      workspace: cfoWs, self: 'cfo', deliverOwnerAnswer,
      message: msg(7, 'm-no-cid', 'cmo', 'cfo', 'victim-session', encodeHubNoticePayload({
        kind: 'owner-answer', text: 'UNCORRELATED',
      })),
    })
    const snap = readCollaborationInbox(cfoWs)
    expect(snap.signoffRequests[0]?.status).toBe('open')
    expect(snap.outboundSignoffs[0]?.status).toBe('sent')
    expect(snap.outboundSuggestions[0]?.status).toBe('sent')
    expect(snap.suggestions[0]?.chairmanPinned).toBe(false)
    expect(deliverOwnerAnswer).not.toHaveBeenCalled()
  })
})

// 负例留证 2026-12-22：BUG-974 —— 空白 payload.consultId 不回退 parentId 丢答复；suggestion 先写记录后去重产生重复记录。
describe('BUG-974：owner-answer consultId 归一化与 suggestion 记录去重', () => {
  it('BUG-974：空白 payload.consultId 回退 message.parentId 并传给 deliverOwnerAnswer；同 source 不重复写培养记录', () => {
    const ws = mkdtempSync(join(tmpdir(), 'dsh-notice-974-'))
    roots.push(ws)
    mkdirSync(join(ws, '.dsh-company'), { recursive: true })
    const deliverOwnerAnswer = vi.fn().mockReturnValue(true)
    const message: HubMessageView = {
      ...msg(10, 'm-ws-cid', 'cfo', 'ceo', 'ceo-root', encodeHubNoticePayload({
        kind: 'owner-answer', text: 'ANS', consultId: '   ',
      })),
      parentId: 'c-parent-974',
    }
    routeIncomingHubNotice({ workspace: ws, self: 'ceo', message, deliverOwnerAnswer })
    expect(deliverOwnerAnswer).toHaveBeenCalledTimes(1)
    const firstCall = deliverOwnerAnswer.mock.calls[0] as [HubMessageView, string] | undefined
    expect(firstCall?.[0].parentId).toBe('c-parent-974')

    const sMsg = msg(11, 'm-sug-974', 'cfo', 'ceo', 't1', encodeHubNoticePayload({
      kind: 'suggestion', suggestionId: 's-974', expectation: 'keep', body: 'body',
    }))
    // 第一次写入
    routeIncomingHubNotice({ workspace: ws, self: 'ceo', message: sMsg, deliverOwnerAnswer })
    const recordsDir = join(ws, '.dsh-company/cultivation/records')
    const countBefore = readdirSync(recordsDir).filter(f => f.endsWith('.md')).length
    // 模拟 inbox 条目被驱逐且 seq 未覆盖（强制重走 writeRecord 路径）
    writeCollaborationInbox(ws, { ...EMPTY_COLLABORATION_INBOX })
    routeIncomingHubNotice({ workspace: ws, self: 'ceo', message: sMsg, deliverOwnerAnswer })
    const countAfter = readdirSync(recordsDir).filter(f => f.endsWith('.md')).length
    expect(countBefore).toBe(1)
    expect(countAfter).toBe(1)
  })
})

// 负例留证 2026-12-22：BUG-975 —— pendingOwnerAnswers 触及 1MB 边界时若被 boundCollaborationInbox 驱逐，水位不得推进。
describe('BUG-975：routeIncomingHubNotice 对 1MB 边界未投递 owner-answer 实施反压', () => {
  it('BUG-975：超过 1MB 将迫使 pendingOwnerAnswers 驱逐时返回 false 且不推进 lastNoticeSeq 或丢旧项', () => {
    const ws = mkdtempSync(join(tmpdir(), 'dsh-notice-975-'))
    roots.push(ws)
    mkdirSync(join(ws, '.dsh-company'), { recursive: true })
    const bigText = 'x'.repeat(3900)
    const pendingOwnerAnswers = Array.from({ length: 245 }, (_, i) => ({
      hubMessageId: `pa-${i}`, seq: i + 1, fromSeat: 'cfo', threadKey: 'ceo-root',
      text: bigText, consultId: `c-${i}`, receivedAt: '2026-12-22T00:00:00Z',
    }))
    writeCollaborationInbox(ws, { ...EMPTY_COLLABORATION_INBOX, lastNoticeSeq: 245, pendingOwnerAnswers })
    const before = readCollaborationInbox(ws)
    expect(before.pendingOwnerAnswers.length).toBeGreaterThan(200)
    const deliverOwnerAnswer = vi.fn().mockReturnValue(false)
    let ok = true
    let lastSeq = 245
    for (let j = 246; j < 280; j += 1) {
      ok = routeIncomingHubNotice({
        workspace: ws,
        self: 'ceo',
        deliverOwnerAnswer,
        message: msg(j, `pa-over-${j}`, 'cfo', 'ceo', 'ceo-root', encodeHubNoticePayload({
          kind: 'owner-answer', text: bigText, consultId: `c-over-${j}`,
        })),
      })
      if (!ok) {
        lastSeq = j - 1
        break
      }
    }
    expect(ok).toBe(false)
    const after = readCollaborationInbox(ws)
    expect(after.lastNoticeSeq).toBe(lastSeq)
    expect(after.pendingOwnerAnswers.some(item => item.hubMessageId === 'pa-0')).toBe(true)
  })
})

// 负例留证 2026-12-23：BUG-1016 —— routeIncomingHubNotice 先调用不可逆的 deliverOwnerAnswer 再写盘水位，写盘失败致重复唤醒。
describe('BUG-1016：owner-answer 先落盘水位再唤醒 agent', () => {
  it('BUG-1016：收件箱写盘失败时不得先调用 deliverOwnerAnswer，且返回 false', () => {
    const ws = mkdtempSync(join(tmpdir(), 'dsh-notice-1016-'))
    roots.push(ws)
    const dir = join(ws, '.dsh-company')
    mkdirSync(dir, { recursive: true })
    // Put a directory at collaboration-inbox.json? Wait — make dir read-only or symlink unsafe; read-only dir blocks atomic write
    const deliverOwnerAnswer = vi.fn().mockReturnValue(true)
    writeCollaborationInbox(ws, EMPTY_COLLABORATION_INBOX)
    chmodSync(dir, 0o500)
    try {
      const ok = routeIncomingHubNotice({
        workspace: ws,
        self: 'ceo',
        deliverOwnerAnswer,
        message: msg(1, 'pa-1016', 'cfo', 'ceo', 'ceo-root', encodeHubNoticePayload({
          kind: 'owner-answer', text: 'YES', consultId: 'c-1016',
        })),
      })
      expect(ok).toBe(false)
      expect(deliverOwnerAnswer).not.toHaveBeenCalled()
    } finally {
      chmodSync(dir, 0o755)
    }
  })
})
