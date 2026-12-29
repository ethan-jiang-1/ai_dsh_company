/** 「待办」注意力读模型（原「需要你」；keyless 完成定义）。 */
import { describe, expect, it, vi } from 'vitest'
import {
  ESCALATION_MARK,
  PRESENT_TOOL_NAME,
  STREAM_ITEM_CAP,
  ATTENTION_SUMMARY_MAX,
  approvalFromPayload,
  attentionItemKey,
  attentionSummary,
  attentionTone,
  buildApprovalCopy,
  hasBoundary,
  mergeAttention,
  pendingApprovals,
  pendingAsks,
  pendingDecisionCount,
  pendingQuestions,
  questionListOf,
  streamAttentionBounded,
  type AttentionBoundaries,
  type AttentionEventLike,
  type LivePending,
} from '../../../packages/company-pack/src/lib/presence/attention.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createMergedAttentionObservable } from '../../../packages/company-pack/src/client/contract/attention-source.ts'
import type { SessionPageFace } from '../../../packages/company-pack/src/client/contract/attention-history.ts'
import { makeSessionHistoryRecord, makeSessionPageOk } from '../../support/dsh-client-contract-fixtures.ts'
import { formatAttentionWhat } from '../../../packages/company-pack/src/client/tabs/AttentionTab.tsx'
import { en, zh, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'

const dictT = (dict: Record<string, string>) => ((key: string, params?: Record<string, string | number>) => {
  const template = dict[key] ?? ''
  return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
}) as CompanyT
const zhT = dictT(zh)
const enT = dictT(en)

/**
 * 只测纯函数与登记处生命周期（毫秒级）。真页面的观察者链路（远端事件 → 面板行）是认证档：
 * `client-load-smoke`（装配零失败）+ 真会话挂起问询实证（guides/dev-loop §9.1 分层）。
 */

/** 造一条 team/message/queued 事件。 */
const messageEvent = (senderName: string, text: string, time = 1_000): AttentionEventLike => ({
  type: 'team/message/queued',
  time,
  data: { message: { senderName, content: [{ type: 'text', text }] } },
})

/** 造一条 tool/call 事件。 */
const toolCallEvent = (name: string, argumentsJson: string | undefined, time = 1_000): AttentionEventLike => ({
  type: 'tool/call',
  time,
  data: { callId: `call-${time}`, name, arguments: argumentsJson },
})

describe('streamAttention · 升级待处理', () => {
  it('只折带 canonical 升级标记的消息，摘要去掉标记', () => {
    const items = streamAttentionBounded([
      messageEvent('vp-eng', `${ESCALATION_MARK}现场支持谁顶？`),
      messageEvent('vp-sales', '客户没有异议'),
    ], 'lead-1', 'CEO').items
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ kind: 'escalation', who: 'vp-eng', what: '现场支持谁顶？', jumpTo: 'lead-1' })
  })

  it('canonical 升级标记是 [NEEDS-CLARIFICATION]，字面量可直接折', () => {
    expect(ESCALATION_MARK).toBe('[NEEDS-CLARIFICATION]')
    const items = streamAttentionBounded([
      messageEvent('vp-eng', '[NEEDS-CLARIFICATION]现场支持谁顶？'),
    ], 'lead-1', 'CEO').items
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ kind: 'escalation', what: '现场支持谁顶？' })
  })

  it('多行消息取首行；空升级消息给 escalation-empty token', () => {
    const items = streamAttentionBounded([
      messageEvent('coo', `${ESCALATION_MARK}并行池已满\n要不要挪项目？`),
      messageEvent('cfo', ESCALATION_MARK),
    ], 'lead-1', 'CEO').items
    expect(items[0]!.what).toBe('并行池已满')
    expect(items[1]!.whatToken).toEqual({ kind: 'escalation-empty' })
    expect(formatAttentionWhat(items[1]!, zhT)).toBe('（空）')
    expect(formatAttentionWhat(items[1]!, enT)).toBe('(empty)')
  })

  it('超过上限只留最近 STREAM_ITEM_CAP 条', () => {
    const events = Array.from({ length: STREAM_ITEM_CAP + 3 }, (_, i) =>
      messageEvent('vp-eng', `${ESCALATION_MARK}问题 ${i}`, i + 1))
    const items = streamAttentionBounded(events, 'lead-1', 'CEO').items
    expect(items).toHaveLength(STREAM_ITEM_CAP)
    expect(items.at(-1)!.what).toBe(`问题 ${STREAM_ITEM_CAP + 2}`)
  })
})

describe('streamAttention · 完成通知', () => {
  it('只折 present 工具调用；参数解析出 title token', () => {
    const items = streamAttentionBounded([
      toolCallEvent('skill', '{"name":"chairing"}', 900),
      toolCallEvent(PRESENT_TOOL_NAME, '{"title":"支持 SLA 承诺页","slug":"support-sla-page"}', 1_000),
      { ...toolCallEvent(PRESENT_TOOL_NAME, '{"title":"已编排 Seq 交付"}', 1_100), seq: 11 },
    ], 'lead-1', 'CEO').items
    expect(items).toHaveLength(2)
    expect(items[0]).toMatchObject({ kind: 'completion', who: 'CEO', whatToken: { kind: 'completion', label: '支持 SLA 承诺页' }, jumpTo: 'lead-1' })
    expect(items[1]).toMatchObject({ kind: 'completion', eventKey: 11, whatToken: { kind: 'completion', label: '已编排 Seq 交付' } })
    expect(formatAttentionWhat(items[0]!, zhT)).toBe('交付完成：支持 SLA 承诺页')
    expect(formatAttentionWhat(items[0]!, enT)).toBe('Delivered: 支持 SLA 承诺页')
  })

  it('参数缺失 / 非法 JSON / 无已知字段都给 completion fallback token', () => {
    const items = streamAttentionBounded([
      toolCallEvent(PRESENT_TOOL_NAME, undefined, 1),
      toolCallEvent(PRESENT_TOOL_NAME, '{oops', 2),
      toolCallEvent(PRESENT_TOOL_NAME, '{"other":1}', 3),
    ], 'lead-1', 'CEO').items
    expect(items.map(item => item.whatToken)).toEqual([
      { kind: 'completion', label: null },
      { kind: 'completion', label: null },
      { kind: 'completion', label: null },
    ])
    expect(items.map(item => formatAttentionWhat(item, zhT))).toEqual(['交付完成：交付物', '交付完成：交付物', '交付完成：交付物'])
    expect(items.map(item => formatAttentionWhat(item, enT))).toEqual(['Delivered: Deliverable', 'Delivered: Deliverable', 'Delivered: Deliverable'])
  })
})

describe('mergeAttention', () => {
  const live: LivePending[] = [
    { kind: 'approval', sessionId: 's-approval', what: '预算 $600/月', since: 3_000 },
    { kind: 'question', sessionId: 's-question', what: '今晚吃什么？', since: 5_000 },
  ]

  it('等人的（挂起）在前按时间倒序，告知的在后（含刷新后历史重建的审批仍排在较新的升级前）', () => {
    const items = mergeAttention(live, [
      { kind: 'completion', who: 'CEO', what: '交付完成：X', time: 9_000, jumpTo: 'lead-1' },
      { kind: 'escalation', who: 'vp-eng', what: '需拍板架构', time: 8_000, jumpTo: 'lead-1' },
      { kind: 'approval', id: 'hist-a1', who: 's-old', what: 'request_signoff', time: 2_000, jumpTo: 's-old' },
    ])
    expect(items.map(item => item.kind)).toEqual(['question', 'approval', 'approval', 'completion', 'escalation'])
  })

  it('问询/审批条目的 who 是 sessionId 占位（面板负责 displayTitle 解析）', () => {
    const [first] = mergeAttention(live, [])
    expect(first).toMatchObject({ who: 's-question', jumpTo: 's-question' })
  })
})

describe('标签与色调', () => {
  it('类别色调：等人的醒目、告知的低调', () => {
    expect(attentionTone('approval')).toBe('danger')
    expect(attentionTone('completion')).toBe('outline')
  })
})

describe('createAttentionRegistry · 生命周期', () => {
  it('begin 登记 / 返回的销账函数移除；多实例互不干扰', () => {
    const registry = createAttentionRegistry()
    expect(registry.list()).toHaveLength(0)
    const doneA = registry.begin({ kind: 'question', sessionId: 's-a', what: 'A', since: 1 })
    registry.begin({ kind: 'approval', sessionId: 's-b', what: 'B', since: 2 })
    expect(registry.list()).toHaveLength(2)
    doneA()
    expect(registry.list()).toMatchObject([{ kind: 'approval', sessionId: 's-b' }])
  })
})

describe('pendingApprovals · 待办历史重建（刷新后仍能看到已挂起审批；事故背景见 _backlog/bugs 的同名卡）', () => {
  const asked = (id: string, time: number, toolName = 'request_signoff', reason = '双签线') => ({
    type: 'approval/asked',
    time,
    data: { id, toolName, reason },
  })
  const decided = (id: string, time: number) => ({ type: 'approval/decided', time, data: { id, outcome: 'allowed-once' } })

  it('问了没答 → 一条待批；答了 → 消失', () => {
    expect(pendingApprovals([asked('a1', 1000)], 's1').items).toHaveLength(1)
    expect(pendingApprovals([asked('a1', 1000), decided('a1', 2000)], 's1').items).toHaveLength(0)
  })

  it('多个请求只保留仍挂起的那条，按时间倒序', () => {
    const items = pendingApprovals([asked('a1', 1000), asked('a2', 3000), decided('a1', 4000)], 's1').items
    expect(items.map(item => item.time)).toEqual([3000])
    expect(items[0]?.kind).toBe('approval')
    expect(items[0]?.jumpTo).toBe('s1')
    expect(items[0]?.what).toContain('request_signoff')
  })

  it('mergeAttention 对同一条挂起去重（活体优先）', () => {
    // 同一条 = 同一身份：活体现在带审批 id（观察者从 approval/request 透传），去重按 id 而非摘要。
    const live = [{ kind: 'approval' as const, sessionId: 's1', id: 'a1', what: 'request_signoff：双签线', since: 1000 }]
    const merged = mergeAttention(live, pendingApprovals([asked('a1', 1000)], 's1').items)
    expect(merged).toHaveLength(1)
    expect(merged[0]?.time).toBe(1000)
  })
})

// 分支补齐（coverage ratchet 要求「只升不降」）：重建器的边角形态——缺工具名、reason 只有空白、
// 无关 id 的 decided、超出上限被截断。这些分支此前只在真页面/事件流里偶然走到。
describe('pendingApprovals · 边角形态', () => {
  const asked = (id: string, time: number, data: Record<string, unknown>) => ({ type: 'approval/asked', time, data: { id, ...data } })
  const decided = (id: string, time: number) => ({ type: 'approval/decided', time, data: { id } })

  it('缺 toolName ⇒ approval-missing-tool token，仍算挂起', () => {
    const [item] = pendingApprovals([asked('a1', 1000, {})], 's1').items
    expect(item?.whatToken).toEqual({ kind: 'approval-missing-tool' })
    expect(formatAttentionWhat(item!, zhT)).toBe('（工具名缺失）')
    expect(formatAttentionWhat(item!, enT)).toBe('(tool name missing)')
  })

  it('reason 只有空白 ⇒ 只显示工具名（不挂一串空格）', () => {
    const [item] = pendingApprovals([asked('a1', 1000, { toolName: 'bash', reason: '   ' })], 's1').items
    expect(item?.what).toBe('bash')
  })

  it('decided 指向别的 id ⇒ 原挂起项不动', () => {
    expect(pendingApprovals([asked('a1', 1000, { toolName: 'bash' }), decided('other', 2000)], 's1').items).toHaveLength(1)
  })

  it('非审批事件 / 缺 id 的事件被忽略', () => {
    const events = [
      { type: 'user/message', time: 1, data: { text: 'x' } },
      { type: 'approval/asked', time: 2, data: {} },
      { type: 'approval/asked', time: 3, data: null },
    ]
    expect(pendingApprovals(events as never, 's1').items).toHaveLength(0)
  })

  it('超过 STREAM_ITEM_CAP ⇒ 截断到上限', () => {
    const many = Array.from({ length: STREAM_ITEM_CAP + 3 }, (_, i) => asked(`a${String(i)}`, 1000 + i, { toolName: 'bash' }))
    expect(pendingApprovals(many, 's1').items).toHaveLength(STREAM_ITEM_CAP)
  })
})

describe('attentionTone（类别 → 色调）', () => {
  it('四类各给一种色调（面板 Tag 外观的唯一来源）', () => {
    expect([attentionTone('question'), attentionTone('approval'), attentionTone('escalation'), attentionTone('completion')])
      .toEqual(['warning', 'danger', 'info', 'outline'])
  })
})

// 摘要边界（BUG-295）：外部文本（模型写的审批理由）长度无上界，列表行必须折叠；
// 活体登记与历史重建必须用**同一个**折叠函数，否则 mergeAttention 的去重键对不上、同一条会重复。
// 负例留证 2026-11-22：把 attentionSummary 改成恒等函数（不折叠）后 `vitest run tests/client/wiring/attention.spec.ts` 3 failed（钳制/压平/去重）；还原后 23/23 绿。BUG-295
describe('attentionSummary · 摘要边界（BUG-295）', () => {
  const long = `折扣线双签：${'理由'.repeat(500)}`

  it('短文本原样；长文本被折叠到上限并带省略号', () => {
    expect(attentionSummary('双签')).toBe('双签')
    const summary = attentionSummary(long)
    expect(summary.length).toBeLessThanOrEqual(ATTENTION_SUMMARY_MAX)
    expect(summary.endsWith('…')).toBe(true)
  })

  it('换行与连续空白压成单空格（列表行不会被多段撑开）', () => {
    expect(attentionSummary('第一段\n\n第二段\t第三段')).toBe('第一段 第二段 第三段')
  })

  it('活体与历史同源折叠 ⇒ 同一条审批去重后只剩一行', () => {
    const live = [{ kind: 'approval' as const, sessionId: 's-b', id: 'a1', what: attentionSummary(`request_signoff：${long}`), since: 1000 }]
    const items = mergeAttention(live, pendingApprovals([
      { type: 'approval/asked', time: 1000, data: { id: 'a1', toolName: 'request_signoff', reason: long } },
    ], 's-b').items)
    expect(items).toHaveLength(1)
    expect(items[0]?.what.length).toBeLessThanOrEqual(ATTENTION_SUMMARY_MAX)
  })

  it('完整详情仍可达：重建条目带 detail（未折叠）', () => {
    const [item] = pendingApprovals([
      { type: 'approval/asked', time: 1000, data: { id: 'a1', toolName: 'request_signoff', reason: long } },
    ], 's-b').items
    expect(item?.detail).toContain(long.slice(0, 40))
    expect(item?.detail?.length).toBeGreaterThan(ATTENTION_SUMMARY_MAX)
  })
})

// 身份 ≠ 摘要（BUG-299）：两条**不同 id** 的挂起审批，哪怕理由一字不差，也必须显示两条——
// 少一条 = 一次审批被藏起来。同一 id 的 live+history 仍只一条（不能反向重复）。
// 负例留证 2026-11-22：把 attentionItemKey 改回 kind+jumpTo+what 后 `vitest run tests/client/wiring/attention.spec.ts` 1
// failed（两条同摘要审批塌成一条）；还原后 27/27 绿。BUG-299
describe('mergeAttention · 按身份去重（BUG-299）', () => {
  const asked = (id: string, time: number, reason: string) => ({
    type: 'approval/asked' as const, time, data: { id, toolName: 'request_signoff', reason },
  })

  it('两条同摘要、不同 id ⇒ 2 条（不被摘要吞掉）', () => {
    const rebuilt = pendingApprovals([asked('a1', 1000, 'same reason'), asked('a2', 2000, 'same reason')], 's-1')
    expect(mergeAttention([], rebuilt.items)).toHaveLength(2)
  })

  it('同一 id 的 live + history ⇒ 1 条（身份相同不重复）', () => {
    const live = [{ kind: 'approval' as const, sessionId: 's-1', id: 'a1', what: attentionSummary('request_signoff：same reason'), since: 1000 }]
    const rebuilt = pendingApprovals([asked('a1', 1000, 'same reason')], 's-1')
    expect(mergeAttention(live, rebuilt.items)).toHaveLength(1)
  })

  it('活体条目的 detail 在 merge 后仍在（刷新前后都能看全文）', () => {
    const live = [{
      kind: 'approval' as const, sessionId: 's-1', id: 'a1',
      what: attentionSummary(`request_signoff：${'长理由'.repeat(50)}`),
      detail: `request_signoff：${'长理由'.repeat(50)}`,
      since: 1000,
    }]
    const [item] = mergeAttention(live, [])
    expect(item?.detail).toContain('request_signoff')
    expect(item?.id).toBe('a1')
  })

  it('列表 key 同一身份一致、不同身份不同（不会撞 key）', () => {
    const one = pendingApprovals([asked('a1', 1000, 'same')], 's-1').items[0]!
    const two = pendingApprovals([asked('a2', 1000, 'same')], 's-1').items[0]!
    expect(attentionItemKey(one)).not.toBe(attentionItemKey(two))
    expect(attentionItemKey(one)).toBe(attentionItemKey({ ...one }))
  })
})

// 身份不许回落到内容（BUG-312）：问询活体在登记时合成 id；
// 无 id 的消息类用时间定位，**绝不**用摘要（同文两条会撞 key）。
// 负例留证 2026-11-22：把 key 的无 id 分支改回按 what 后 `vitest run tests/client/wiring/attention.spec.ts` 1 failed（同文消息类撞 key）。BUG-312
describe('attentionItemKey · 同文不同条不撞 key（BUG-312）', () => {
  it('两条时间不同的同文消息类 ⇒ 两个 key（不按摘要）', () => {
    const base = { kind: 'escalation' as const, who: 'CEO', what: '同一句话', jumpTo: 's-1' }
    expect(attentionItemKey({ ...base, time: 1 })).not.toBe(attentionItemKey({ ...base, time: 2 }))
  })

  it('有 id 的条目按 id 区分（同文同日也各不相同）', () => {
    const base = { kind: 'approval' as const, who: 's-1', what: '同文', time: 1, jumpTo: 's-1' }
    expect(attentionItemKey({ ...base, id: 'a' })).not.toBe(attentionItemKey({ ...base, id: 'b' }))
  })
})

// 负例留证 2026-11-22：`pendingApprovals` 不带 `capped` 后 `vitest run tests/client/wiring/attention.spec.ts` 1 failed。BUG-320
// 审批流上限必须报出来：同一会话 6 条挂起审批只显示 5 条，第 6 条不能静默消失。
describe('pendingApprovals：上限与计数（BUG-320）', () => {
  it('多出上限 ⇒ capped = 超出的条数', () => {
    const many = Array.from({ length: STREAM_ITEM_CAP + 1 }, (_, i) => ({ type: 'approval/asked' as const, time: 1000 + i, data: { id: `a${String(i)}`, toolName: 'bash' } }))
    const rebuilt = pendingApprovals(many, 's1')
    expect(rebuilt.items).toHaveLength(STREAM_ITEM_CAP)
    expect(rebuilt.capped).toBe(1)
  })

  it('没超上限 ⇒ capped = 0', () => {
    expect(pendingApprovals([{ type: 'approval/asked', time: 1, data: { id: 'a', toolName: 'bash' } }], 's1').capped).toBe(0)
  })
})

// 答案以真实 DSH v4 事件落盘（BUG-319 / BUG-432）：tool/result.data.message.toolCallId（排除 pending: true / TOOL_OUTCOME_UNKNOWN）
// 与 user/message(source.kind === 'user-question-reply')。
// 负例留证 2026-11-23：`pendingAsks` 只返回审批后 `vitest run tests/client/wiring/attention.spec.ts` 4 failed（未答问询不出现）。BUG-319
// 负例留证 2026-12-04：pendingQuestions 若读不存在的 data.callId 或影子事件 user-questions/answered ⇒ 真实 DSH v4 已答问询永久滞留待办（BUG-432）；
// pendingApprovals 若不在 turn/end 清算 ⇒ 崩溃恢复后永久卡死（BUG-436）。BUG-432 BUG-436
describe('pendingAsk/重建问询（BUG-319 / BUG-432 / BUG-436）', () => {
  const call = (callId: string, question: string, time: number) => ({
    type: 'tool/call' as const, time, data: { callId, name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ question }] }) },
  })
  const result = (callId: string, time: number, text = '已确认') => ({
    type: 'tool/result' as const,
    time,
    data: { turn: 1, step: 1, message: { role: 'tool', toolCallId: callId, source: { kind: 'tool', callId }, content: [{ type: 'text', text }] } },
  })

  it('未答问询 ⇒ 进「等你处理」（刷新后仍在）', () => {
    const items = pendingAsks([call('c1', '要不要并行两条线？', 1000)], 's-1').items
    expect(items).toHaveLength(1)
    expect(items[0]?.kind).toBe('question')
    expect(items[0]?.what).toContain('并行')
  })

  it('BUG-432：真实 DSH v4 tool/result(data.message.toolCallId) 结算已答问询；timed pending:true 保持挂起直至 user-question-reply', () => {
    expect(pendingAsks([call('c1', '要不要并行？', 1000), result('c1', 2000)], 's-1').items).toHaveLength(0)

    // 定时问询 120s 超时返回 pending: true，必须保持挂起；收到 user/message(user-question-reply) 后消账
    const timedEvents = [
      call('q-timed', '确认发布口径？', 1000),
      result('q-timed', 2000, JSON.stringify({ pending: true, callId: 'q-timed' })),
    ]
    expect(pendingAsks(timedEvents, 's-1').items).toHaveLength(1)
    expect(pendingAsks([
      ...timedEvents,
      { type: 'user/message', time: 3000, data: { source: { kind: 'user-question-reply', callId: 'q-timed', outcome: 'answered' } } },
    ], 's-1').items).toHaveLength(0)

    // TOOL_OUTCOME_UNKNOWN 同样保持定时问询挂起
    expect(pendingAsks([
      call('q-unk', '等待恢复回答？', 1000),
      { type: 'tool/result', time: 2000, data: { turn: 1, step: 1, message: { toolCallId: 'q-unk' }, error: { name: 'ToolError', code: 'TOOL_OUTCOME_UNKNOWN' } } },
    ], 's-1').items).toHaveLength(1)
  })

  it('BUG-436：turn/end 清算当轮未决 approval/asked，不误清跨回合定时 ask_user_question', () => {
    const items = pendingAsks([
      { type: 'approval/asked' as const, time: 1000, data: { id: 'apr-1', toolName: 'request_signoff', reason: 'budget' } },
      call('q-timed', '跨回合继续等回答？', 1100),
      result('q-timed', 1200, JSON.stringify({ pending: true, callId: 'q-timed' })),
      { type: 'turn/end' as const, time: 1300, data: { reason: { kind: 'interrupted' } } },
    ], 's-1').items
    expect(items.map(i => i.kind)).toEqual(['question'])
    expect(items[0]?.id).toBe('q-timed')
  })

  // 负例留证 2026-12-05：BUG-557 —— pendingQuestions 忽略 turn/end ⇒ 中断回合的 ask_user_question 永久滞留待办；本用例红；按 open/continued 分流清算后绿。
  it('BUG-557：turn/end 清算未出结果的 open 问询，continued 定时问询跨回合保活', () => {
    const turnEnd = { type: 'turn/end' as const, time: 2000, data: { reason: { kind: 'interrupted' } } }
    expect(pendingQuestions([call('q-open', '中断的问询？', 1000), turnEnd], 's-1')).toHaveLength(0)
    expect(pendingAsks([call('q-open', '中断的问询？', 1000), turnEnd], 's-1').items).toHaveLength(0)

    const continued = [
      call('q-timed', '跨回合继续等？', 1000),
      result('q-timed', 1100, JSON.stringify({ pending: true, callId: 'q-timed' })),
      turnEnd,
    ]
    expect(pendingQuestions(continued, 's-1').map(i => i.id)).toEqual(['q-timed'])
  })

  it('arguments 坏 / 缺问题 ⇒ question-missing token，仍算挂起（不静默丢）', () => {
    const broken = [
      { type: 'tool/call' as const, time: 1, data: { callId: 'c1', name: 'ask_user_question', arguments: '{not json' } },
      { type: 'tool/call' as const, time: 2, data: { callId: 'c2', name: 'ask_user_question', arguments: JSON.stringify({ questions: [] }) } },
    ]
    const items = pendingAsks(broken, 's-1').items
    expect(items).toHaveLength(2)
    expect(items[0]?.whatToken).toEqual({ kind: 'question-missing' })
    expect(formatAttentionWhat(items[0]!, zhT)).toBe('（问询内容缺失）')
  })

  it('审批与问询一起回来，按时间倒序', () => {
    const events = [
      { type: 'approval/asked' as const, time: 1000, data: { id: 'a1', toolName: 'request_signoff', reason: 'r' } },
      call('c1', '问题', 2000),
    ]
    const items = pendingAsks(events, 's-1').items
    expect(items.map(item => item.kind)).toEqual(['question', 'approval'])
  })
})

describe('duty 最终文本点名需本人（S3 第二档文本线索）', () => {
  const assistant = (text: string, time = 100) => ({
    type: 'assistant/message' as const,
    time,
    data: { turn: 1, message: { id: `assistant-${String(time)}`, content: [{ type: 'text', text }] } },
  })
  const ended = {
    type: 'turn/end' as const, time: 101, data: { turn: 1, reason: { kind: 'completed' } },
  }

  it('duty 会话最后一轮 completed 文本点名需本人 ⇒ 可见 question；非 duty 会话不越界', () => {
    const events = [
      assistant('这笔折扣超过红线，需要 CFO 本人签核并决定是否批准。'),
      ended,
    ]
    const duty = pendingAsks(events, 'duty-abc-g1').items
    expect(duty).toHaveLength(1)
    expect(duty[0]).toMatchObject({ kind: 'question', jumpTo: 'duty-abc-g1' })
    expect(duty[0]?.what).toContain('本人')
    expect(pendingAsks(events, 'normal-session').items).toHaveLength(0)
  })

  it('owner 之后发消息后文本待答即消失', () => {
    const ownerReply = { type: 'user/message' as const, time: 200, data: { id: 'owner-reply', source: { kind: 'user' } } }
    expect(pendingAsks([
      assistant('需要本人确认这笔折扣。'), ended, ownerReply,
    ], 'duty-abc-g1').items).toHaveLength(0)
  })

  it('已有结构化 pending question 时不重复添加文本项', () => {
    const events = [
      {
        type: 'tool/call' as const, time: 90,
        data: { callId: 'ask-1', name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ question: '是否批准？' }] }) },
      },
      {
        type: 'tool/result' as const, time: 95,
        data: { message: { toolCallId: 'ask-1', content: [{ type: 'text', text: JSON.stringify({ pending: true }) }] } },
      },
      assistant('需要本人决定，已留下问询。'),
      ended,
    ]
    expect(pendingAsks(events, 'duty-abc-g1').items.map(item => item.kind)).toEqual(['question'])
  })
})

// 问询重建的分支补齐：缺 arguments / 空字符串 / 非字符串、data 为 null、
// user-questions/answered 口径、带 detail 的正例。少一条就少一个「下次坏这里没人发现」。
describe('pendingAsks · 形状边角（重建问询）', () => {
  it('缺 arguments / 空串 / 非字符串 ⇒ question-missing token；data null 的事件被忽略', () => {
    const items = pendingAsks([
      { type: 'tool/call', time: 1, data: { callId: 'a', name: 'ask_user_question' } },
      { type: 'tool/call', time: 2, data: { callId: 'b', name: 'ask_user_question', arguments: '   ' } },
      { type: 'tool/call', time: 3, data: { callId: 'c', name: 'ask_user_question', arguments: 42 } },
      { type: 'tool/call', time: 4, data: null },
    ] as never, 's-1').items
    expect(items).toHaveLength(3)
    expect(items.every(item => item.whatToken?.kind === 'question-missing')).toBe(true)
  })

  it('正例带 detail（悬停可看全文）', () => {
    const items = pendingAsks([{
      type: 'tool/call', time: 1,
      data: { callId: 'c1', name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ question: '全文在这里' }] }) },
    }], 's-1').items
    expect(items[0]?.detail).toBe('全文在这里')
  })

  it('user/message(user-question-reply) 延迟回答同样算「答过」（不认影子事件 user-questions/answered）', () => {
    const items = pendingAsks([
      { type: 'tool/call', time: 1, data: { callId: 'c1', name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ question: 'q' }] }) } },
      { type: 'user/message', time: 2, data: { source: { kind: 'user-question-reply', callId: 'c1', outcome: 'answered' } } },
    ] as never, 's-1').items
    expect(items).toHaveLength(0)
  })
})

// 负例留证 2026-11-23：去掉 hasBoundary 的任一维后 `vitest run tests/client/wiring/attention.spec.ts` 1 failed。BUG-327 / BUG-328 / BUG-330
// 边界汇总：判据只有一处 hasBoundary；任一维度异常就不许说「没有」。
describe('AttentionBoundaries · 单一空态判据（BUG-328）', () => {
  const none = { eventsTruncated: false, candidates: { total: 0, capped: 0 }, asksCapped: 0, window: 'none' as const, failed: 0 }

  it('六维全清 ⇒ hasBoundary=false（可以说「没有」）', () => {
    expect(hasBoundary(none)).toBe(false)
  })

  it('任一维异常 ⇒ true（空态必须压住）', () => {
    expect(hasBoundary({ ...none, eventsTruncated: true })).toBe(true)
    expect(hasBoundary({ ...none, candidates: null })).toBe(true)
    expect(hasBoundary({ ...none, candidates: { total: 25, capped: 5 } })).toBe(true)
    expect(hasBoundary({ ...none, asksCapped: 1 })).toBe(true)
    expect(hasBoundary({ ...none, window: 'some' })).toBe(true)
    expect(hasBoundary({ ...none, failed: 2 })).toBe(true)
    expect(hasBoundary({ ...none, streamError: true })).toBe(true)
  })
})

// 跨源身份（BUG-325）：问询的活体 id 是合成的、历史 id 是 callId——同一条问询只许出现一次；
// 源内仍按 id（保 312：同文两条不同 id 不合并）。
// 负例留证 2026-11-23：去掉跨源内容去重后 `vitest run tests/client/wiring/attention.spec.ts` 1 failed（同一条问询两行）。BUG-325
describe('mergeAttention · 跨源问询去重（BUG-325）', () => {
  const live = (what: string, id: string) => ({ kind: 'question' as const, sessionId: 's-1', id, what, since: 1000 })
  const history = (what: string, id: string) => ({ kind: 'question' as const, who: 's-1', id, what, time: 1000, jumpTo: 's-1' })

  it('活体与历史同文同源 ⇒ 合并成一条（活体优先）', () => {
    const merged = mergeAttention([live('要不要并行？', 'question:1:1')], [history('要不要并行？', 'call-1')])
    expect(merged).toHaveLength(1)
    expect(merged[0]?.id).toBe('question:1:1')
  })

  it('两条活体同文不同 id ⇒ 仍是两条（312 的成果不许回退）', () => {
    expect(mergeAttention([live('要不要并行？', 'question:1:1'), live('要不要并行？', 'question:1:2')], [])).toHaveLength(2)
  })

  it('两条历史同文不同 callId ⇒ 仍是两条（源内按 id）', () => {
    expect(mergeAttention([], [history('要不要并行？', 'call-1'), history('要不要并行？', 'call-2')])).toHaveLength(2)
  })
})

// 多问题（BUG-331）：一次 ask_user_question 带 N 个问题 ⇒ 一条条目 + 「共 N 个问题」，detail 放全部。
// 负例留证 2026-11-23：只读第一个问题后 `vitest run tests/client/wiring/attention.spec.ts` 1 failed（缺「共 N 个问题」）。BUG-331
// 负例留证 2026-11-27：pendingQuestions 遇到不匹配的 user-question-reply 时若不按精确 callId 对账会错消它条问询（原 BUG-401 的 user-questions/answered 已被
// BUG-432 对齐真实 DSH v4 事件替换）；精确对账后绿。BUG-401
describe('pendingQuestions · 多问题请求（BUG-331）', () => {
  const call = (argumentsText: string) => ({ type: 'tool/call' as const, time: 1000, data: { callId: 'c1', name: 'ask_user_question', arguments: argumentsText } })

  it('三个问题 ⇒ 一条条目、whatToken 为 question-multi(3)、detail 列出全部', () => {
    const [item] = pendingQuestions([call(JSON.stringify({ questions: [{ question: 'A' }, { question: 'B' }, { question: 'C' }] }))], 's-1')
    expect(item?.whatToken).toEqual({ kind: 'question-multi', first: 'A', count: 3 })
    expect(formatAttentionWhat(item!, zhT)).toBe('A（共 3 个问题）')
    expect(formatAttentionWhat(item!, enT)).toBe('A (3 questions)')
    expect(item?.detail).toContain('B')
    expect(item?.detail).toContain('C')
  })

  it('单个问题 ⇒ 不加计数后缀', () => {
    const [item] = pendingQuestions([call(JSON.stringify({ questions: [{ question: '只有一个' }] }))], 's-1')
    expect(item?.what).toBe('只有一个')
  })

  it('BUG-401 / BUG-432：无匹配 callId 的 user-question-reply 不会误消其它未答问询（精确 callId 对账）', () => {
    const items = pendingQuestions([
      { type: 'user/message', time: 900, data: { source: { kind: 'user-question-reply', callId: 'orphan-answer' } } },
      { type: 'tool/call', time: 1000, data: { callId: 'call-1', name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ question: 'Q1?' }] }) } },
      { type: 'user/message', time: 1050, data: { source: { kind: 'user-question-reply', callId: 'call-1' } } },
    ], 's-1')
    expect(items).toEqual([])
  })
})

// questionListOf 的形状边角（331 的读取函数）：非字符串问题 / 空问题被过滤；
// arguments 不是 JSON 时返回空数组（调用方给占位）。
describe('questionListOf · 形状边角', () => {
  it('非字符串与空问题被过滤', () => {
    expect(questionListOf(JSON.stringify({ questions: [{ question: 42 }, { question: '  ' }, { question: '真问题' }] }))).toEqual(['真问题'])
  })

  it('坏 JSON / 缺 questions ⇒ 空数组', () => {
    expect(questionListOf('{not json')).toEqual([])
    expect(questionListOf(JSON.stringify({}))).toEqual([])
    expect(questionListOf(undefined)).toEqual([])
  })
})

// 负例留证 2026-11-24：attentionItemKey 去掉 eventKey 分支、或 merge 恢复「流内 seen.add」⇒ 本组红。BUG-359
describe('attention 事件身份（BUG-359）', () => {
  const escalation = (seq: number, body: string, time = 1_700_000_000_000): AttentionEventLike => ({
    type: 'team/message/queued',
    time,
    seq,
    data: { message: { senderName: 'ceo', content: [{ type: 'text', text: `[NEEDS-CLARIFICATION] ${body}` }] } },
  })

  it('同毫秒两条不同升级（seq 不同）都保留且 key 不同', () => {
    const items = streamAttentionBounded([escalation(1, 'first'), escalation(2, 'second')], 'lead-1', 'CEO').items
    expect(items).toHaveLength(2)
    const merged = mergeAttention([], items)
    expect(merged).toHaveLength(2)
    expect(attentionItemKey(merged[0]!)).not.toBe(attentionItemKey(merged[1]!))
  })

  it('同一条事件在 live/历史两源出现仍只显示一条（回归 BUG-325）', () => {
    const items = streamAttentionBounded([escalation(7, 'dup')], 'lead-1', 'CEO').items
    const historyApproval = { kind: 'approval' as const, who: 's1', what: '预算', id: 'a1', time: 1_700_000_000_000, jumpTo: 's1' }
    const liveApproval = { kind: 'approval' as const, sessionId: 's1', what: '预算', id: 'a1', since: 1_700_000_000_000 }
    // live 与历史各一份同 id 审批 → 一条
    expect(mergeAttention([liveApproval], [historyApproval])).toHaveLength(1)
    // 历史内部重复的同一条无 id 事件：seq 键相同但无强 id → 保留（seq 才是个体身份）
    expect(mergeAttention([], [...items, ...items])).toHaveLength(2)
    // 有 id 的审批在历史内部重复 = 同一条被重建两次 → 去重
    const approval = { kind: 'approval' as const, who: 's1', what: '预算', id: 'a1', time: 1, jumpTo: 's1' }
    expect(mergeAttention([], [approval, approval])).toHaveLength(1)
  })

  it('createAttentionRegistry 支持 snapshot/subscribe 广播且重复销账幂等', () => {
    const reg = createAttentionRegistry()
    let calls = 0
    const unsub = reg.subscribe(() => { calls += 1 })
    expect(reg.snapshot()).toEqual([])
    const release = reg.begin({ kind: 'approval', sessionId: 's1', id: 'a1', what: '预算', since: 1 })
    expect(calls).toBe(1)
    expect(reg.snapshot()).toHaveLength(1)
    release()
    release()
    expect(calls).toBe(2)
    expect(reg.snapshot()).toHaveLength(0)
    unsub()
  })
})

// 负例留证 2026-11-27：去掉 approvalFromPayload/pendingApprovals 的 callId 透传或 mergeAttention 跨源 callId/预算消重 ⇒ BUG-388 用例红（live+history 叠成
// 2 条）；还原后绿。BUG-388
describe('跨源无 id 审批消重（BUG-388）', () => {
  it('live approval/request 缺 id 但带 callId 时，与历史 approval/asked 1:1 消重只留 1 条', () => {
    const live = [{
      kind: 'approval' as const,
      sessionId: 's1',
      callId: 'call-1',
      what: attentionSummary('request_signoff: 折扣线双签'),
      since: 2000,
    }]
    const history = pendingApprovals([{
      type: 'approval/asked',
      time: 1990,
      data: { id: 'uuid-1', callId: 'call-1', toolName: 'request_signoff', reason: '折扣线双签' },
    }], 's1').items
    const merged = mergeAttention(live, history)
    expect(merged).toHaveLength(1)
    expect(merged[0]?.time).toBe(2000)
  })

  it('同摘要不同 callId 的两条审批绝不塌缩（1 live + 2 history → 2 条且 key 互异）', () => {
    const live = [{
      kind: 'approval' as const,
      sessionId: 's1',
      callId: 'call-1',
      what: attentionSummary('request_signoff: 同摘要'),
      since: 2000,
    }]
    const history = pendingApprovals([
      { type: 'approval/asked', time: 1990, data: { id: 'uuid-1', callId: 'call-1', toolName: 'request_signoff', reason: '同摘要' } },
      { type: 'approval/asked', time: 1995, data: { id: 'uuid-2', callId: 'call-2', toolName: 'request_signoff', reason: '同摘要' } },
    ], 's1').items
    const merged = mergeAttention(live, history)
    expect(merged).toHaveLength(2)
    expect(new Set(merged.map(attentionItemKey)).size).toBe(2)
  })

  it('live 缺 id 且缺 callId 时按内容 1:1 预算抵消，多出同摘要历史仍保留', () => {
    const live = [{
      kind: 'approval' as const,
      sessionId: 's1',
      what: attentionSummary('request_signoff: 同摘要'),
      since: 2000,
    }]
    const history = pendingApprovals([
      { type: 'approval/asked', time: 1990, data: { id: 'uuid-1', toolName: 'request_signoff', reason: '同摘要' } },
      { type: 'approval/asked', time: 1995, data: { id: 'uuid-2', toolName: 'request_signoff', reason: '同摘要' } },
    ], 's1').items
    expect(mergeAttention(live, [history[0]!])).toHaveLength(1)
    expect(mergeAttention(live, history)).toHaveLength(2)

    const liveWithId = [{
      kind: 'approval' as const,
      sessionId: 's1',
      id: 'uuid-live-only',
      what: attentionSummary('request_signoff: 同摘要'),
      since: 2000,
    }]
    expect(mergeAttention(liveWithId, [history[0]!])).toHaveLength(2)

    const liveCallOnly = [{
      kind: 'approval' as const,
      sessionId: 's1',
      callId: 'call-live',
      what: attentionSummary('request_signoff: 仅活体有 callId'),
      since: 2000,
    }]
    expect(mergeAttention(liveCallOnly, history)).toHaveLength(3)
    expect(attentionItemKey({ kind: 'approval', who: 's1', what: 'w', callId: 'c1', time: 1, jumpTo: 's1' })).toContain('call:c1')
    expect(approvalFromPayload({ callId: 'c1', toolName: 'bash', reason: 'r' })?.callId).toBe('c1')
    expect(approvalFromPayload({ callId: '', toolName: 'bash', reason: 'r' })?.callId).toBeUndefined()
  })
})

// 负例留证 2026-12-25：前缀相同（>160 字）的两条不同问询被 attentionSummary 折叠成同串后跨源预算键撞 key → 合并后丢 1 条。
//   BUG-1145 修复前红，修复后绿。
describe('R8-F9 BUG-1145 question content key after summary fold', () => {
  it('BUG-1145：两条前缀相同正文不同的挂起问询 live↔history 合并后仍为 2 条', () => {
    const prefix = '请确认第 3 步的预算口径：'.repeat(20)
    const q1 = `${prefix}方案 A（保守）`
    const q2 = `${prefix}方案 B（激进）`
    expect(attentionSummary(q1)).toBe(attentionSummary(q2))
    const merged = mergeAttention(
      [{ kind: 'question', sessionId: 's1', what: attentionSummary(q1), since: 100 }],
      [{ kind: 'question', who: 's1', id: 'hist-q2', what: attentionSummary(q2), time: 90, jumpTo: 's1' }],
    )
    expect(merged).toHaveLength(2)
    // 控制组：短而不同的两条仍为 2
    expect(mergeAttention(
      [{ kind: 'question', sessionId: 's1', what: 'Q-A?', since: 100 }],
      [{ kind: 'question', who: 's1', id: 'h', what: 'Q-B?', time: 90, jumpTo: 's1' }],
    )).toHaveLength(2)
  })
})

describe('presentLabel 与 buildApprovalCopy 边界分支补测', () => {
  it('present files[] 非法元素、纯斜杠路径、description 与空白 description 兜底', () => {
    const slashOnly = streamAttentionBounded([
      toolCallEvent(PRESENT_TOOL_NAME, JSON.stringify({ files: [null, { path: '///' }] }), 1),
    ], 'lead-1', 'CEO').items
    expect(slashOnly[0]?.whatToken).toEqual({ kind: 'completion', label: '///' })

    const withDesc = streamAttentionBounded([
      toolCallEvent(PRESENT_TOOL_NAME, JSON.stringify({ files: [{ path: '', description: '季度简报' }] }), 2),
    ], 'lead-1', 'CEO').items
    expect(withDesc[0]?.whatToken).toEqual({ kind: 'completion', label: '季度简报' })

    const blankDesc = streamAttentionBounded([
      toolCallEvent(PRESENT_TOOL_NAME, JSON.stringify({ files: [{ path: '', description: '   ' }] }), 3),
    ], 'lead-1', 'CEO').items
    expect(blankDesc[0]?.whatToken).toEqual({ kind: 'completion', label: null })
  })

  it('buildApprovalCopy 覆盖字符串 displayReason、空 locale、无有效摘要与带括号详情', () => {
    expect(buildApprovalCopy('request_signoff', '毛利红线：低于阈值（补充详情）', '   ').whatToken)
      .toMatchObject({ kind: 'approval', toolName: 'request_signoff' })

    expect(buildApprovalCopy('request_signoff', '', 'plain string reason').whatToken)
      .toMatchObject({ kind: 'approval', reason: 'plain string reason' })

    expect(buildApprovalCopy('request_signoff', '', { zh: '   ', en: 'EN only', extra: 123 }).whatToken)
      .toMatchObject({ kind: 'approval', reason: 'EN only' })

    expect(buildApprovalCopy('request_signoff', '', { zh: '   ', en: '   ' }).whatToken)
      .toEqual({ kind: 'approval', toolName: 'request_signoff' })

    expect(buildApprovalCopy('request_signoff', '只有单行无冒号', undefined).whatToken)
      .toMatchObject({ kind: 'approval', reason: '只有单行无冒号' })

    const withDetail = buildApprovalCopy('request_signoff', '毛利线：摘要（括号详情）', undefined)
    expect(withDetail.detail).toContain('括号详情')

    expect(pendingDecisionCount([
      { kind: 'approval' },
      { kind: 'question' },
      { kind: 'escalation' },
      { kind: 'completion' },
    ])).toBe(3)
    expect(pendingDecisionCount([])).toBe(0)

    const noDesc = streamAttentionBounded([
      toolCallEvent(PRESENT_TOOL_NAME, JSON.stringify({ files: [{ path: '' }] }), 4),
    ], 'lead-1', 'CEO').items
    expect(noDesc[0]?.whatToken).toEqual({ kind: 'completion', label: null })

    expect(approvalFromPayload({
      id: 'a',
      toolName: 'request_signoff',
      reason: 'r',
      displayReason: { zh: '折扣审批' },
    })?.displayReason).toEqual({ zh: '折扣审批' })

    expect(buildApprovalCopy('request_signoff', '：仅摘要无红线', undefined).whatToken)
      .toMatchObject({ kind: 'approval', reason: '仅摘要无红线' })

    const enFallback = buildApprovalCopy('request_signoff', '', { zh: '：   ', en: 'Margin: quote (detail body)' })
    expect(enFallback.whatToken).toMatchObject({ kind: 'approval', reason: 'Margin: quote' })
    expect(enFallback.detail).toContain('detail body')

    const rawFallback = buildApprovalCopy('request_signoff', '：   ', { zh: '：   ' })
    expect(rawFallback.whatToken).toMatchObject({ kind: 'approval', reason: '：' })

    const markerOnly = buildApprovalCopy('request_signoff', '[detail] only', { zh: '[detail] only' })
    expect(markerOnly.whatToken).toMatchObject({ kind: 'approval', reason: '[detail] only' })
  })
})

// 负例留证 2026-12-27：共享 attention 源订阅当刻 ready:true → HQ 跳过扫描用空 boundary 下结论，BUG-1213 用例红；settled 前 ready=false 后绿。BUG-1213
describe('B1-a · 共享 attention 源首轮扫描落地前不得 ready（BUG-1213）', () => {
  it('BUG-1213：订阅当刻 ready=false；扫描未 resolve 仍 false；resolve 后才 true', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = {
      getSnapshot: () => ({
        byId: {
          'ceo-a': { id: 'ceo-a', cwd: '/ws/a', updatedAt: 20, retainedBy: { mainView: 1 } },
        },
        projectionsBySession: {},
      }),
      subscribe: () => () => {},
    }
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const pageHistory = vi.fn<SessionPageFace>(async () => {
      await gate
      return makeSessionPageOk([
        makeSessionHistoryRecord({
          type: 'approval/asked',
          seq: 1,
          time: 1000,
          data: { id: 'apr-after-settle', toolName: 'bash', reason: 'after scan settled' },
        }),
      ])
    })
    const handle = createMergedAttentionObservable({ attention, sessionsList, pageHistory, refreshMs: 0 })
    try {
      expect(handle.historyObservable.getSnapshot().ready).toBe(false)
      const off = handle.historyObservable.subscribe(() => {})
      expect(handle.historyObservable.getSnapshot().ready).toBe(false)
      expect(handle.historyObservable.getSnapshot().items).toEqual([])
      expect(pageHistory).toHaveBeenCalled()
      expect(handle.historyObservable.getSnapshot().ready).toBe(false)

      release()
      await vi.waitFor(() => {
        expect(handle.historyObservable.getSnapshot().ready).toBe(true)
        expect(handle.historyObservable.getSnapshot().items.map(item => item.id)).toEqual(['apr-after-settle'])
      }, { timeout: 5000 })
      off()
    } finally {
      handle.dispose()
    }
  })
})

// 负例留证 2026-12-27：presentLabel 只读顶层 title/slug/path → vendor files[].path 形状 present 永远回退 Deliverable，BUG-1216 用例红。BUG-1216
describe('B1-b · presentLabel 读 vendor files[].path（BUG-1216）', () => {
  it('BUG-1216：vendor 形状的 present 参数 → completion label 是文件名基名，what 带真实文件名', () => {
    const event: AttentionEventLike = {
      type: 'tool/call',
      time: 1,
      seq: 1,
      data: {
        callId: 'c1',
        name: 'present',
        arguments: JSON.stringify({ files: [{ path: '/ws/.dsh-company/deliverables/x/final.md' }] }),
      },
    }
    const items = streamAttentionBounded([event], 'lead-1', 'CEO').items
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      kind: 'completion',
      whatToken: { kind: 'completion', label: 'final.md' },
    })
    expect(items[0]?.what).toContain('final.md')
    expect(items[0]?.what).not.toBe('Deliverable')
  })

  it('BUG-1216：旧顶层 title 形状仍兼容；files 没 path 时用 description 兜底', () => {
    const legacy: AttentionEventLike = {
      type: 'tool/call',
      time: 1,
      seq: 1,
      data: { name: 'present', arguments: JSON.stringify({ title: 'Audit Brief' }) },
    }
    expect(streamAttentionBounded([legacy], 'lead-1', 'CEO').items[0]?.whatToken).toEqual({ kind: 'completion', label: 'Audit Brief' })
    const described: AttentionEventLike = {
      type: 'tool/call',
      time: 2,
      seq: 2,
      data: { name: 'present', arguments: JSON.stringify({ files: [{ description: 'Founder note' }] }) },
    }
    expect(streamAttentionBounded([described], 'lead-1', 'CEO').items[0]?.whatToken).toEqual({ kind: 'completion', label: 'Founder note' })
  })
})

// 负例留证 2026-12-27：streamAttention 每类 slice(-5) 无 capped → 第 6 条静默消失且 hasBoundary=false，BUG-1217 用例红；带 capped 后绿。BUG-1217
/** Round 3 · B1-b streamAttention 每类上限的边界值（BUG-1217）。 */
describe('B1-b · streamAttention 每类上限带 capped 边界（BUG-1217）', () => {
  const escalationEvent = (i: number): AttentionEventLike => ({
    type: 'team/message/queued',
    time: 1_000 + i,
    seq: 10 + i,
    data: {
      message: {
        senderName: 'vp-eng',
        content: [{ type: 'text', text: `[NEEDS-CLARIFICATION] question ${i}` }],
      },
    },
  })

  it('BUG-1217：6 条 escalation → 5 条 + capped=1；hasBoundary 认 streamCapped', () => {
    const events = Array.from({ length: 6 }, (_, i) => escalationEvent(i))
    const bounded = streamAttentionBounded(events, 'lead-a', 'CEO')
    expect(bounded.items).toHaveLength(5)
    expect(bounded.total).toBe(6)
    expect(bounded.capped).toBe(1)
    expect(bounded.truncated).toBe(true)

    const boundaries: AttentionBoundaries = {
      eventsTruncated: false,
      candidates: { total: 1, capped: 0 },
      asksCapped: 0,
      window: 'none',
      failed: 0,
      streamCapped: bounded.capped,
    }
    expect(hasBoundary(boundaries)).toBe(true)
  })
})

describe('UI-19：streamAttention 具名交付去重保留最新条', () => {
  it('同会话重复具名 present 调用仅保留最新一条', () => {
    const items = streamAttentionBounded([
      { ...toolCallEvent(PRESENT_TOOL_NAME, '{"files":[{"path":"out/org-atlas.html"}]}', 1_000), seq: 1 },
      { ...toolCallEvent(PRESENT_TOOL_NAME, '{"files":[{"path":"out/summary.md"}]}', 1_500), seq: 2 },
      { ...toolCallEvent(PRESENT_TOOL_NAME, '{"files":[{"path":"out/org-atlas.html"}]}', 2_000), seq: 3 },
    ], 'lead-1', 'CEO').items
    expect(items).toHaveLength(2)
    expect(items[0]).toMatchObject({ eventKey: 2, whatToken: { kind: 'completion', label: 'summary.md' } })
    expect(items[1]).toMatchObject({ eventKey: 3, whatToken: { kind: 'completion', label: 'org-atlas.html' } })
  })
})
