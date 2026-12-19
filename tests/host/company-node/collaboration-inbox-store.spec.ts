// 负例留证 2026-12-19：若把 suggestion/signoff-request/duty-correction/receipt 错误投递给 agent.followup，
// 或重启重复消费同一个 hubMessageId，下列断言即红。
/**
 * 证明什么：结构化 Hub notice 按子类型分流——仅 `owner-answer` 投递给存活父会话；
 * `suggestion` 落本节点 `open` 培养记录 + 桶 3（幂等去重、零模型唤醒）；
 * `signoff-request` / `signoff-receipt` / `suggestion-receipt` / `duty-correction` 仅更新持久化
 * `.dsh-company/collaboration-inbox.json` 并推进 `lastNoticeSeq`（零模型唤醒、零 Hub /ack）。
 * 不证明什么：浏览器四桶 UI 渲染（见 `tests/client/ux/company-hq.spec.ts`）。
 */
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  readCollaborationInbox,
  updateCollaborationInbox,
  writeCollaborationInbox,
} from '../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { routeIncomingHubNotice } from '../../../packages/company-pack/src/host/company-node/notice-router.ts'
import {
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
    const replayedOwner = msg(10, 'notice_old_owner', 'ceo', 'cfo', 'ceo-s1', 'old answer')
    routeIncomingHubNotice({ workspace, self: 'cfo', message: replayedOwner, deliverOwnerAnswer })
    expect(deliverOwnerAnswer).not.toHaveBeenCalled()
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

    const ownerMsg = msg(15, 'notice_owner_1', 'cfo', 'ceo', 'ceo-s1', '[cfo duty follow-up - owner answered]\nCONFIRMED')
    routeIncomingHubNotice({ workspace, self: 'ceo', message: ownerMsg, deliverOwnerAnswer })
    expect(deliverOwnerAnswer).toHaveBeenCalledTimes(1)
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
    expect(inbox.signoffRequests.find(r => r.requestId === 'r1')?.status).toBe('decided')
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
})
