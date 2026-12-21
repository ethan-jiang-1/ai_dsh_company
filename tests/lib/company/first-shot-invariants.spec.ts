/**
 * 首次提交高质量（First-Shot Commit Quality）四类高危面不变量与跨消费者差分守卫。
 *
 * 证明什么：
 * 1. 状态机与账本穷尽性：`HUB_MESSAGE_TERMINAL_STATE` 覆盖全部 `HubMessageState`；`INBOX_FIELD_EVICTION_POLICY`
 *    覆盖 `CollaborationInboxSnapshot` 全部字段，且每个 evictable 桶超大时均能被 `boundCollaborationInbox` 压回预算内；
 *    四桶派生满足守恒性（同一 duty 已有 live question 时，任意条数的 needs-owner 均不重复占位）。
 * 2. 双投影与文档解析对拍：`requirements-check`、`prd-check` 与 `delivery-check` 在成对引号、分隔符组合、
 *    非对象文档与路径遍历输入上行为一致且永不抛未捕获异常。
 * 3. 多端与多 Hub 隔离：`enqueueHubNotice` 在不同 `hubUrl` 共享同一 `dedupKey` 时互不吞并，同 Hub 同 key 保持幂等。
 * 4. 落点安全对称性：`validateCompanyHome` 对 `<DSH_HOME>/{company,storages,sessions}` 双向重叠（等于/包含/落入）一律拒，
 *    普通子目录 `<DSH_HOME>/workspace` 放行。
 *
 * 不证明什么：不证明真浏览器渲染、真进程启动、跨进程并发锁或真模型行为。
 */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  boundCollaborationInbox,
  COLLABORATION_INBOX_BUCKET_KEYS,
  COLLABORATION_INBOX_MAX_BYTES,
  deriveFourBuckets,
  EMPTY_COLLABORATION_INBOX,
  INBOX_FIELD_EVICTION_POLICY,
  type CollaborationInboxSnapshot,
} from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'
import { HUB_MESSAGE_TERMINAL_STATE } from '../../../packages/company-pack/src/host/hub/hub-server.ts'
import type { HubMessageState } from '../../../packages/company-pack/src/host/hub/hub-store.ts'
import { enqueueHubNotice, readHubNoticeOutbox } from '../../../packages/company-pack/src/host/company-node/hub-notice-outbox.ts'
import { validateCompanyHome } from '../../../packages/company-pack/src/host/run-bundle/bootstrap.ts'
import { checkRequirements } from '../../../packages/company-pack/src/lib/docs/requirements-check.ts'
import { parsePrdHeadings } from '../../../packages/company-pack/src/lib/docs/prd-check.ts'
import { validateDeliveryRules } from '../../../packages/company-pack/src/lib/docs/delivery-check.ts'

describe('高危面 1 · 状态机与账本穷尽性及四桶守恒不变量', () => {
  it('HUB_MESSAGE_TERMINAL_STATE 对全部 HubMessageState 精确分类且不漏终态', () => {
    const allStates: readonly HubMessageState[] = ['pending', 'claimed', 'done', 'failed', 'canceled', 'acked', 'sent']
    expect(Object.keys(HUB_MESSAGE_TERMINAL_STATE).sort()).toEqual([...allStates].sort())
    expect(HUB_MESSAGE_TERMINAL_STATE.pending).toBe(false)
    expect(HUB_MESSAGE_TERMINAL_STATE.claimed).toBe(false)
    for (const terminal of ['done', 'failed', 'canceled', 'acked', 'sent'] as const) {
      expect(HUB_MESSAGE_TERMINAL_STATE[terminal]).toBe(true)
    }
  })

  it('INBOX_FIELD_EVICTION_POLICY 穷尽所有快照字段且每个 evictable 桶超大时均被压回字节预算', () => {
    const snapshotKeys = [
      ...Object.keys(EMPTY_COLLABORATION_INBOX),
      'outboundConsults',
      'hubInstanceId',
    ].sort()
    expect(Object.keys(INBOX_FIELD_EVICTION_POLICY).sort()).toEqual(snapshotKeys)

    const evictableKeys = Object.entries(INBOX_FIELD_EVICTION_POLICY)
      .filter(([, policy]) => policy === 'evictable')
      .map(([key]) => key)
      .sort()
    expect([...COLLABORATION_INBOX_BUCKET_KEYS].sort()).toEqual(evictableKeys)
    expect(COLLABORATION_INBOX_BUCKET_KEYS.length).toBeGreaterThan(0)

    const pad = 'x'.repeat(2_000)
    const count = 600
    const buildOversized = (bucket: (typeof COLLABORATION_INBOX_BUCKET_KEYS)[number]): CollaborationInboxSnapshot => {
      switch (bucket) {
        case 'seenNoticeIds':
          return { ...EMPTY_COLLABORATION_INBOX, seenNoticeIds: Array.from({ length: count }, (_, i) => `n-${String(i)}-${pad}`) }
        case 'outboundConsults':
          return {
            ...EMPTY_COLLABORATION_INBOX,
            outboundConsults: Array.from({ length: count }, (_, i) => ({
              consultId: `c-${String(i)}`, toSeat: 'vp-eng', threadKey: `t-${String(i)}-${pad}`, createdAt: '2026-12-21T00:00:00Z',
            })),
          }
        case 'dutyAnswered':
          return {
            ...EMPTY_COLLABORATION_INBOX,
            dutyAnswered: Array.from({ length: count }, (_, i) => ({
              consultId: `c-${String(i)}`, dutySessionId: 'd1', fromSeat: 'vp-eng', threadKey: 't',
              promptSummary: pad, replySummary: pad, status: 'tier1-answered' as const, updatedAt: '2026-12-21T00:00:00Z',
            })),
          }
        case 'suggestions':
          return {
            ...EMPTY_COLLABORATION_INBOX,
            suggestions: Array.from({ length: count }, (_, i) => ({
              hubMessageId: `m-${String(i)}`, suggestionId: `s-${String(i)}`, fromSeat: 'cmo', expectation: pad, body: pad,
              chairmanPinned: false, localRecordId: `r-${String(i)}`, status: 'open' as const, createdAt: '2026-12-21T00:00:00Z',
            })),
          }
        case 'outboundSuggestions':
          return {
            ...EMPTY_COLLABORATION_INBOX,
            outboundSuggestions: Array.from({ length: count }, (_, i) => ({
              suggestionId: `s-${String(i)}`, toSeat: 'cmo', localRecordId: `r-${String(i)}`, expectation: pad,
              chairmanPinned: false, status: 'sent' as const, createdAt: '2026-12-21T00:00:00Z',
            })),
          }
        case 'signoffRequests':
          return {
            ...EMPTY_COLLABORATION_INBOX,
            signoffRequests: Array.from({ length: count }, (_, i) => ({
              hubMessageId: `m-${String(i)}`, requestId: `q-${String(i)}`, fromSeat: 'cfo', line: 'l', summary: pad,
              status: 'open' as const, createdAt: '2026-12-21T00:00:00Z',
            })),
          }
        case 'outboundSignoffs':
          return {
            ...EMPTY_COLLABORATION_INBOX,
            outboundSignoffs: Array.from({ length: count }, (_, i) => ({
              requestId: `q-${String(i)}`, toSeat: 'cfo', line: 'l', summary: pad,
              status: 'sent' as const, createdAt: '2026-12-21T00:00:00Z',
            })),
          }
        case 'corrections':
          return {
            ...EMPTY_COLLABORATION_INBOX,
            corrections: Array.from({ length: count }, (_, i) => ({
              hubMessageId: `m-${String(i)}`, fromSeat: 'ceo', dutySessionId: 'd1', text: pad, receivedAt: '2026-12-21T00:00:00Z',
            })),
          }
        case 'pendingOwnerAnswers':
          return {
            ...EMPTY_COLLABORATION_INBOX,
            pendingOwnerAnswers: Array.from({ length: count }, (_, i) => ({
              hubMessageId: `m-${String(i)}`, seq: i + 1, fromSeat: 'ceo', threadKey: 't', text: pad, receivedAt: '2026-12-21T00:00:00Z',
            })),
          }
      }
    }

    for (const bucket of COLLABORATION_INBOX_BUCKET_KEYS) {
      const oversized = buildOversized(bucket)
      const beforeBytes = new TextEncoder().encode(JSON.stringify(oversized)).byteLength
      expect(beforeBytes, `${bucket} 夹具必须先超字节上限`).toBeGreaterThan(COLLABORATION_INBOX_MAX_BYTES)
      const bounded = boundCollaborationInbox(oversized)
      const afterBytes = new TextEncoder().encode(JSON.stringify(bounded)).byteLength
      expect(afterBytes, `${bucket} 经 boundCollaborationInbox 后必须 ≤ 预算`).toBeLessThanOrEqual(COLLABORATION_INBOX_MAX_BYTES)
    }

    // 已结项优先于未结项被驱逐（验证重构后的 isSettledInboxEntry 保留优先级语义）
    const mixedSuggestions: CollaborationInboxSnapshot = {
      ...EMPTY_COLLABORATION_INBOX,
      suggestions: [
        ...Array.from({ length: 200 }, (_, i) => ({
          hubMessageId: `open-${String(i)}`, suggestionId: `open-${String(i)}`, fromSeat: 'cmo',
          expectation: pad, body: pad, chairmanPinned: false, localRecordId: `r-open-${String(i)}`,
          status: 'open' as const, createdAt: '2026-12-21T00:00:00Z',
        })),
        ...Array.from({ length: 200 }, (_, i) => ({
          hubMessageId: `done-${String(i)}`, suggestionId: `done-${String(i)}`, fromSeat: 'cmo',
          expectation: pad, body: pad, chairmanPinned: false, localRecordId: `r-done-${String(i)}`,
          status: 'adopted' as const, createdAt: '2026-12-21T00:00:00Z',
        })),
      ],
    }
    const trimmedMixed = boundCollaborationInbox(mixedSuggestions)
    const remainingOpen = trimmedMixed.suggestions.filter(s => s.status === 'open').length
    const remainingAdopted = trimmedMixed.suggestions.filter(s => s.status === 'adopted').length
    expect(remainingOpen).toBe(200)
    expect(remainingAdopted).toBeLessThan(200)
  })

  it('四桶派生守恒不变量：同一 duty 有 live question 时，无论有多少条 needs-owner 均不重复占桶', () => {
    for (const needsOwnerCount of [1, 2, 5]) {
      const inbox: CollaborationInboxSnapshot = {
        ...EMPTY_COLLABORATION_INBOX,
        dutyAnswered: [
          ...Array.from({ length: needsOwnerCount }, (_, i) => ({
            consultId: `c-live-${String(i)}`,
            dutySessionId: 'duty-a',
            fromSeat: 'vp-eng',
            threadKey: `t-${String(i)}`,
            promptSummary: 'p',
            replySummary: 'r',
            status: 'needs-owner' as const,
            updatedAt: '2026-12-21T00:00:00Z',
          })),
          {
            consultId: 'c-other',
            dutySessionId: 'duty-b',
            fromSeat: 'cfo',
            threadKey: 't-other',
            promptSummary: 'p2',
            replySummary: 'r2',
            status: 'needs-owner' as const,
            updatedAt: '2026-12-21T00:00:00Z',
          },
        ],
      }
      const view = deriveFourBuckets({
        mode: 'multi-node',
        self: 'ceo',
        pendingAttention: [{ kind: 'question', jumpTo: 'duty-a', detail: 'need decision' }],
        inbox,
      })
      const dutyAItems = view.pendingQuestions.filter(item => item.dutySessionId === 'duty-a')
      const dutyBItems = view.pendingQuestions.filter(item => item.dutySessionId === 'duty-b')
      expect(dutyAItems).toHaveLength(1)
      expect(dutyAItems[0]?.source).toBe('attention')
      expect(dutyBItems).toHaveLength(1)
      expect(dutyBItems[0]?.source).toBe('inbox')
    }
  })
})

describe('高危面 2 · 双投影文档解析对拍与畸形/越界路径不变量', () => {
  it('requirements-check 与 prd-check 对成对引号与空白分隔符保持一致，且拒绝非 ISO headings 校验词', () => {
    const quotedPrd = [
      '---',
      'layer: PRD',
      'definition: headings',
      '---',
      '',
      '# PRD',
      '',
      '## Slices',
      '',
      '| slice | Goal | Requirements (explicit ids) | Exit condition |',
      '|---|---|---|---|',
      '| S1 | init | REQ-001 | done |',
      '',
      '## Requirements (definition point)',
      '',
      '### REQ-001 示例需求',
      '',
      '- userStory: 作为老板我希望看到状态',
      '- acceptance:',
      '  - AC-001-1',
      '    - given: 有前置条件',
      '    - when: 触发动作',
      '    - then: 产生结果',
      '- source: ["MR-001", \'MR-002\']',
      '- traces: []',
      '- slice: S1',
      '- type: functional',
      '- priority: P1',
      '- status: draft',
      '- verification: test',
      '- dependsOn: []',
      '- openQuestions: []',
      '- changeLog: []',
    ].join('\n')

    const parsedPrd = parsePrdHeadings(quotedPrd)
    expect(parsedPrd.errors).toEqual([])
    expect(parsedPrd.doc?.requirements[0]?.source).toEqual(['MR-001', 'MR-002'])

    const reqRes = checkRequirements({
      meta: { rel: 'meta.md', text: '---\nnumbering: identity\nlayers: MRD; PRD\n---\n' },
      docs: [
        {
          rel: 'mrd.md',
          text: [
            '---',
            'layer: MRD',
            'definition: json-ledger',
            '---',
            '```json',
            JSON.stringify({
              mrd: {
                version: '1',
                status: 'draft',
                opportunities: [
                  { id: 'MR-001', title: 'A', segment: 's', pain: 'p', evidence: [{ kind: 'fact', source: 'x' }], recommendation: 'go' },
                  { id: 'MR-002', title: 'B', segment: 's', pain: 'p', evidence: [{ kind: 'fact', source: 'x' }], recommendation: 'go' },
                ],
              },
            }),
            '```',
          ].join('\n'),
        },
        { rel: 'prd.md', text: quotedPrd },
      ],
    })
    expect(reqRes.errors).toEqual([])
    expect(reqRes.ok).toBe(true)
    expect(reqRes.layers).toEqual(['MRD', 'PRD'])
    expect(reqRes.index.definitions.find(d => d.id === 'REQ-001')?.source).toEqual(['MR-001', 'MR-002'])

    for (const legacyVerif of ['demo', 'review']) {
      const badPrd = quotedPrd.replace('- verification: test', `- verification: ${legacyVerif}`)
      expect(parsePrdHeadings(badPrd).errors.length).toBeGreaterThan(0)
    }
  })

  it('validateDeliveryRules 对所有越界路径与非对象文档结构化报 bad-file、绝不抛异常或放行', () => {
    const badPaths = [
      'drafts/../../kb/company.md',
      'drafts/../secret.md',
      'drafts/./a.md',
      'drafts//a.md',
      'drafts\\evil.md',
      '/etc/passwd',
      'kb/company.md',
    ]
    for (const file of badPaths) {
      let readCalled = false
      const res = validateDeliveryRules(
        { documents: { doc: { file } } },
        () => { readCalled = true; return { kind: 'text', text: '# ok' } },
      )
      expect(res.ok, `越界路径 ${file} 必须判红`).toBe(false)
      expect(readCalled, `越界路径 ${file} 在 readDraft 前就必须拦截`).toBe(false)
      expect(res.problems[0]?.code).toBe('bad-file')
    }

    for (const malformedJson of ['{"documents":{"doc":null}}', '{"documents":{"doc":"string"}}', '{"documents":{"doc":42}}', '{"documents":{"doc":[]}}']) {
      const parsed = JSON.parse(malformedJson) as Parameters<typeof validateDeliveryRules>[0]
      const res = validateDeliveryRules(
        parsed,
        () => ({ kind: 'text', text: '' }),
      )
      expect(res.ok).toBe(false)
      expect(res.problems[0]?.code).toBe('bad-file')
    }
  })
})

describe('高危面 3 & 4 · 多 Hub 隔离与 host 权威目录双向重叠对称不变量', () => {
  it('enqueueHubNotice 对不同 hubUrl 的相同 dedupKey 互不吞并，同 hubUrl 同 key 保持幂等', () => {
    const ws = mkdtempSync(join(tmpdir(), 'dsh-first-shot-outbox-'))
    try {
      const base = {
        dedupKey: 'signoff:req-1',
        to: 'cfo',
        threadKey: 't1',
        body: 'dsh-notice:v1:{}',
        createdAt: '2026-12-21T00:00:00Z',
        attempts: 0,
      }
      expect(enqueueHubNotice(ws, { ...base, hubUrl: 'https://hub-a.example' })).toBe(true)
      expect(readHubNoticeOutbox(ws)).toHaveLength(1)
      // 同 hubUrl 同 dedupKey 保持幂等（不新增第二条）
      expect(enqueueHubNotice(ws, { ...base, hubUrl: 'https://hub-a.example' })).toBe(true)
      expect(readHubNoticeOutbox(ws)).toHaveLength(1)
      // 换 hubUrl 后同 dedupKey 独立入队，互不吞并
      expect(enqueueHubNotice(ws, { ...base, hubUrl: 'https://hub-b.example' })).toBe(true)
      expect(readHubNoticeOutbox(ws)).toHaveLength(2)
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  })

  it('validateCompanyHome 对 DSH_HOME 权威子目录（等于/包含/落入其内）双向均拒，普通子目录放行', () => {
    const base = mkdtempSync(join(tmpdir(), 'dsh-first-shot-home-'))
    try {
      const dshHome = join(base, 'home')
      const normalSub = join(dshHome, 'workspace')
      const outside = join(base, 'outside-ws')
      mkdirSync(normalSub, { recursive: true })
      mkdirSync(outside, { recursive: true })

      expect(validateCompanyHome(dshHome, outside).ok).toBe(true)
      expect(validateCompanyHome(dshHome, normalSub).ok).toBe(true)
      expect(validateCompanyHome(dshHome, dshHome).ok).toBe(false)
      expect(validateCompanyHome(dshHome, base).ok).toBe(false)

      for (const authoritySub of ['company', 'storages', 'sessions']) {
        const authDir = join(dshHome, authoritySub)
        const nestedInsideAuth = join(authDir, 'methods', 'ceo')
        const dotDotPrefixChild = join(authDir, '..foo')
        mkdirSync(nestedInsideAuth, { recursive: true })
        mkdirSync(dotDotPrefixChild, { recursive: true })
        expect(validateCompanyHome(dshHome, authDir).ok, `等于 ${authoritySub} 必拒`).toBe(false)
        expect(validateCompanyHome(dshHome, nestedInsideAuth).ok, `落入 ${authoritySub}/methods/ceo 必拒`).toBe(false)
        expect(validateCompanyHome(dshHome, dotDotPrefixChild).ok, `落入 ${authoritySub}/..foo 必拒`).toBe(false)
      }
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })
})
