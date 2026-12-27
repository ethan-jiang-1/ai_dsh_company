/**
 * 培养背景客户端数据面的 keyless 判据（D1=A / D2=A）：
 * 候选会话的角色标签（根 = agentPreset，成员 = parent 的 agentTeam，不 follow Lead）、
 * 成品目录复用、预览读只取第一帧即 return（不拉第二帧 = 不触发 cold promote）。
 */
import type { WorkspaceTextRead } from '../../../packages/company-pack/src/client/contract/cultivation-data.ts'
import { describe, expect, it } from 'vitest'
import {
  contextRowsFromStore,
  contextSessionLabel,
  makeCultivationContextSources,
  projectContextDeliverables,
  projectContextSessions,
  readSessionPreview,
  type ClientSessionSummaryLike,
  type ContextSessionRowLike,
  type FollowLike,
} from '../../../packages/company-pack/src/client/contract/cultivation-context-data.ts'

const row = (over: Partial<ContextSessionRowLike>): ContextSessionRowLike => ({
  sessionId: 'session-1',
  displayTitle: '收口检查',
  cwd: '/company',
  running: false,
  blank: false,
  updatedAt: 1,
  projectionValues: { agentPreset: 'ceo' },
  ...over,
})

const teamParent = row({
  sessionId: 'lead-1',
  displayTitle: '团队会议',
  updatedAt: 5,
  projectionValues: {
    agentPreset: 'ceo',
    agentTeam: { members: [{ id: 'child-cfo', name: 'cfo' }] },
    subagentCatalog: [{ id: 'child-cfo', mode: 'continuable' }],
  },
})

/** 造「只替换成品索引读取」的背景源：索引截断与索引读抛错两组用例共用同一份接线。 */
const sourcesWithCatalogReader = (
  read: (sessionId: string, signal: AbortSignal) => Promise<WorkspaceTextRead>,
) => makeCultivationContextSources({
  getSessions: () => [row({ sessionId: 'current' })],
  follow: async function* () { yield { type: 'snapshot' } },
  readCatalog: read,
})

describe('会话候选投影', () => {
  const rows = [
    row({ sessionId: 'current', displayTitle: '当前', updatedAt: 10 }),
    row({ sessionId: 'root-cfo', displayTitle: '预算复核', projectionValues: { agentPreset: 'cfo' }, updatedAt: 4 }),
    teamParent,
    row({ sessionId: 'child-cfo', displayTitle: '成员会话', origin: 'subagent', parentId: 'lead-1', updatedAt: 3, projectionValues: { agentPreset: 'ceo' } }),
    row({ sessionId: 'blank', displayTitle: '空白', blank: true, updatedAt: 9 }),
    row({ sessionId: 'other-cwd', displayTitle: '别的公司', cwd: '/other', updatedAt: 8 }),
    row({ sessionId: 'no-preset', displayTitle: '标准', projectionValues: {}, updatedAt: 2 }),
  ]

  it('当前会话第一行；空白/跨 cwd 过滤；根按 preset、成员按 parent 的 agentTeam 标角色', () => {
    // BUG-1230 后只接受当前会话的直接子代理：这里以 lead-1 为当前会话，child-cfo 才是合法候选。
    const { items: projected } = projectContextSessions(rows, 'lead-1')
    expect(projected[0]?.sessionId).toBe('lead-1')
    expect(projected.map(item => item.sessionId)).not.toContain('blank')
    expect(projected.map(item => item.sessionId)).not.toContain('other-cwd')
    const child = projected.find(item => item.sessionId === 'child-cfo')
    expect(child?.role).toBe('cfo')
    expect(child?.member).toBe(true)
    expect(child?.ref).toMatchObject({ parentSessionId: 'lead-1', mode: 'continuable' })
    expect(contextSessionLabel(child!)).toBe('成员 cfo（CEO 团队）')
    const root = projected.find(item => item.sessionId === 'root-cfo')
    expect(root?.role).toBe('cfo')
    expect(root?.member).toBe(false)
    expect(contextSessionLabel(root!, role => role === 'cfo' ? 'CFO · 首席财务官' : role)).toBe('CFO · 首席财务官')
    expect(projected.find(item => item.sessionId === 'no-preset')?.role).toBeUndefined()
  })

  it('targetRole 匹配的根会话排在其它根之前；最多 8 行并上报 capped', () => {
    const { items: projected } = projectContextSessions(rows, 'current', 'cfo')
    const order = projected.map(item => item.sessionId)
    expect(order.indexOf('root-cfo')).toBeLessThan(order.indexOf('lead-1'))
    const many = Array.from({ length: 20 }, (_, index) => row({ sessionId: `s-${String(index)}`, updatedAt: index }))
    const bounded = projectContextSessions(many, 's-19')
    expect(bounded.items).toHaveLength(8)
    expect(bounded.capped).toBe(12)
  })

  it('DSH 0.2.2：无 agentTeam.members 时，从子会话 agentPreset 与 subagentCatalog v3 name 识别高管角色且不泄漏 agent-1', () => {
    const lead022 = row({
      sessionId: 'lead-022',
      displayTitle: '新品评审会',
      updatedAt: 10,
      projectionValues: {
        agentPreset: 'ceo',
        agentTeam: { enabled: true, tasks: [] },
        subagentCatalog: [
          { id: 'child-eng', name: 'agent-1', mode: 'continuable', label: 'VP-Eng' },
          { id: 'child-coo', name: 'coo-ops', mode: 'continuable', label: 'COO' },
        ],
      },
    })
    const { items } = projectContextSessions([
      lead022,
      row({
        sessionId: 'child-eng',
        displayTitle: '技术评审',
        origin: 'subagent',
        parentId: 'lead-022',
        updatedAt: 9,
        projectionValues: { agentPreset: 'vp-eng' },
      }),
      row({
        sessionId: 'child-coo',
        displayTitle: '承接评估',
        origin: 'subagent',
        parentId: 'lead-022',
        updatedAt: 8,
        projectionValues: {},
      }),
    ], 'lead-022')
    const eng = items.find(item => item.sessionId === 'child-eng')
    expect(eng?.role).toBe('vp-eng')
    expect(eng?.member).toBe(true)
    expect(eng?.ref).toMatchObject({ parentSessionId: 'lead-022', mode: 'continuable' })
    const coo = items.find(item => item.sessionId === 'child-coo')
    expect(coo?.role).toBe('coo')
    expect(coo?.member).toBe(true)
  })
})

describe('成品候选投影', () => {
  const catalog = JSON.stringify({
    schema: 1,
    generatedAt: '2026-10-23',
    entries: [
      { slug: 'old', path: 'deliverables/old/final.md', kickoff: '2026-10-01', result: 'accepted', summary: '旧' },
      { slug: 'new', path: 'deliverables/new/final.md', kickoff: '2026-10-22', result: 'completed', summary: '新' },
    ],
  })

  it('按 kickoff 倒序并上报 capped；读不到/形状坏给可读错误', () => {
    const result = projectContextDeliverables(catalog)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map(item => item.slug)).toEqual(['new', 'old'])
      expect(result.capped).toBe(0)
    }
    const manyEntries = Array.from({ length: 12 }, (_, index) => ({
      slug: `d-${String(index)}`,
      path: `deliverables/d-${String(index)}/final.md`,
      kickoff: `2026-10-${String(index + 10)}`,
    }))
    const bounded = projectContextDeliverables(JSON.stringify({ schema: 1, generatedAt: 'x', entries: manyEntries }))
    expect(bounded.ok).toBe(true)
    if (bounded.ok) {
      expect(bounded.value).toHaveLength(8)
      expect(bounded.capped).toBe(4)
    }
    expect(projectContextDeliverables(null).ok).toBe(false)
    expect(projectContextDeliverables('{bad').ok).toBe(false)
  })
})

describe('预览读：只取第一帧即 return', () => {
  const events = [
    { type: 'turn/start', data: { turn: 1 }, time: '2026-10-23T14:02:00.000Z' },
    { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '用户：收口前把未决项列一下' }] }, time: '2026-10-23T14:02:00.000Z' },
    { type: 'assistant/message', data: { turn: 1, step: 1, message: { content: [{ type: 'text', text: '分身：已收口' }] } }, time: '2026-10-23T14:02:00.000Z' },
  ]

  it('取到轮次文字；第二帧不被消费（break）', async () => {
    let consumedSecond = false
    const follow: FollowLike = async function* (request) {
      expect(request.maxMessages).toBe(40)
      yield { type: 'snapshot', records: events.map(event => ({ event })) }
      consumedSecond = true
      yield { type: 'event' }
    }
    const result = await readSessionPreview(follow, { ref: 'session-1' }, new AbortController().signal)
    expect(result.ok).toBe(true)
    expect(result.turn?.text).toContain('用户：收口前把未决项列一下')
    expect(consumedSecond).toBe(false)
  })

  it('子会话地址带 parent/mode；无文字给可读原因', async () => {
    let address: unknown
    const follow: FollowLike = async function* (request) {
      address = request.address
      yield { type: 'snapshot', records: [] }
    }
    const result = await readSessionPreview(follow, { ref: 'child-1', parentSessionId: 'parent-1', mode: 'continuable' }, new AbortController().signal)
    expect(address).toEqual({ kind: 'subagent', parentSessionId: 'parent-1', childSessionId: 'child-1', mode: 'continuable' })
    expect(result.ok).toBe(false)
    expect(result.problem).toContain('没有可用的文字背景')
  })

  it('首帧超时 → timeout 标记，不无限等', async () => {
    const follow: FollowLike = async function* (_request, signal) {
      await new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => { reject(new Error('aborted')) })
      })
      yield { type: 'snapshot', records: [] }
    }
    const result = await readSessionPreview(follow, { ref: 'session-1' }, new AbortController().signal, 10)
    expect(result.ok).toBe(false)
    expect(result.timeout).toBe(true)
  })
})

describe('makeCultivationContextSources', () => {
  it('当前 cwd 未知：listSessions 返回 ok:false + 原因（BUG-366）', () => {
    const follow: FollowLike = async function* () { yield { type: 'snapshot', records: [] } }
    const sources = makeCultivationContextSources({
      getSessions: () => [row({ sessionId: 'current', cwd: undefined as never })],
      follow,
      readCatalog: async () => ({ ok: true, eof: true, text: '{}' }),
    })
    const result = sources.listSessions('current')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.problem).toBeTruthy()
  })

  it('三面接线：列表 / 成品 / 预览', async () => {
    const follow: FollowLike = async function* () { yield { type: 'snapshot', records: [] } }
    const sources = makeCultivationContextSources({
      getSessions: () => [row({ sessionId: 'current' })],
      follow,
      readCatalog: async () => ({ ok: true, eof: true, text: JSON.stringify({ schema: 1, generatedAt: '', entries: [{ slug: 'x', path: 'deliverables/x/final.md', kickoff: '2026-10-01', result: 'completed', summary: 's' }] }) }),
    })
    const sessions = sources.listSessions('current')
    expect(sessions.ok).toBe(true)
    const deliverables = await sources.listDeliverables('current', new AbortController().signal)
    expect(deliverables.ok).toBe(true)
    if (sessions.ok) {
      expect(sessions.capped).toBeUndefined()
      const preview = await sources.readPreview(sessions.value[0]!, new AbortController().signal)
      expect(preview.ok).toBe(false)
    }
    const cappedSources = makeCultivationContextSources({
      getSessions: () => Array.from({ length: 10 }, (_, idx) => row({ sessionId: `s-${String(idx)}`, updatedAt: idx })),
      follow,
      readCatalog: async () => ({ ok: false, reason: 'missing' }),
    })
    const cappedList = cappedSources.listSessions('s-9')
    expect(cappedList.ok && cappedList.capped).toBe(2)
  })
})

// 截断的索引 = 读到了前半段：不能拿半个 JSON 当清单，也不能报「读不到」——
// 明确说「超出读取上限」，与「读失败」分开。
describe('makeCultivationContextSources：索引截断', () => {
  it('读失败 ⇒ 点名原因', async () => {
    const s = sourcesWithCatalogReader(async () => ({ ok: false, reason: 'boom' }))
    const result = await s.listDeliverables('current', new AbortController().signal)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.problem).toContain('boom')
  })

  it('读到了但没读完 ⇒ 报「超出读取上限」，不解析半个文件', async () => {
    const s = sourcesWithCatalogReader(async () => ({ ok: true, eof: false, text: '{"schema":1,"entries":[' }))
    const result = await s.listDeliverables('current', new AbortController().signal)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.problem).toContain('上限')
  })
})

// 负例留证 2026-11-24：把过滤式改回「cwd 未知即放行」⇒ 本组红（跨 workspace/无 cwd 候选混入）。BUG-366
describe('projectContextSessions 作用域 fail-closed（BUG-366）', () => {
  const withoutCwd = (r: ContextSessionRowLike): ContextSessionRowLike => {
    const { cwd: _cwd, ...rest } = r
    return rest
  }

  it('当前会话 cwd 未知 ⇒ 零候选 + 可读原因', () => {
    const result = projectContextSessions([withoutCwd(row({ sessionId: 'current' })), row({ sessionId: 'other', cwd: '/ws-b' })], 'current')
    expect(result.items).toEqual([])
    expect(result.problem).toBeTruthy()
  })

  it('候选行 cwd 缺失 ⇒ 排除；子会话经 parent 继承 cwd 才进候选', () => {
    const parent = row({ sessionId: 'current', cwd: '/company' })
    const orphan = withoutCwd(row({ sessionId: 'orphan' }))
    const child = { ...withoutCwd(row({ sessionId: 'child' })), origin: 'subagent' as const, parentId: 'current' }
    const otherChild = { ...withoutCwd(row({ sessionId: 'other-child' })), origin: 'subagent' as const, parentId: 'missing-parent' }
    const ids = projectContextSessions([parent, orphan, child, otherChild], 'current').items.map(item => item.sessionId)
    expect(ids).toEqual(['current', 'child'])
  })

  it('尾斜杠/分隔符差异不算跨工作区', () => {
    const ids = projectContextSessions([
      row({ sessionId: 'current', cwd: '/company/' }),
      row({ sessionId: 'same', cwd: '/company' }),
    ], 'current').items.map(item => item.sessionId)
    expect(ids).toEqual(['current', 'same'])
  })
})

// 负例留证 2026-12-04：若 readSessionPreview 忽略 messageId 直接调用 pickSessionTurn 取最后一轮 ⇒ 从历史回复点的培养永远附带成最后一轮，BUG-468 红；按 messageId 命中对应轮次后绿。BUG-468
describe('readSessionPreview 按 messageId 精确选轮（BUG-468）', () => {
  it('BUG-468：传入早期回复 messageId 时摘取该消息所在轮而非最后一轮', async () => {
    const seenRequests: Array<{ maxMessages: number }> = []
    const follow: FollowLike = async function* (req) {
      seenRequests.push({ maxMessages: req.maxMessages })
      yield {
        type: 'snapshot',
        records: [
          { event: { type: 'turn/start', time: '2026-12-04T01:00:00Z', data: { turn: 1 } } },
          { event: { type: 'user/message', time: '2026-12-04T01:00:01Z', data: { turn: 1, source: { kind: 'user' }, content: [{ type: 'text', text: '第一轮问题' }] } } },
          { event: { type: 'assistant/message', time: '2026-12-04T01:00:02Z', data: { turn: 1, message: { id: 'msg-turn-1', content: [{ type: 'text', text: '第一轮答复' }] } } } },
          { event: { type: 'turn/start', time: '2026-12-04T02:00:00Z', data: { turn: 2 } } },
          { event: { type: 'user/message', time: '2026-12-04T02:00:01Z', data: { turn: 2, source: { kind: 'user' }, content: [{ type: 'text', text: '最新第二轮' }] } } },
          { event: { type: 'assistant/message', time: '2026-12-04T02:00:02Z', data: { turn: 2, message: { id: 'msg-turn-2', content: [{ type: 'text', text: '最新答复' }] } } } },
        ],
      }
    }
    const sources = makeCultivationContextSources({
      getSessions: () => [row({ sessionId: 'current', cwd: '/ws' })],
      follow,
      readCatalog: async () => ({ ok: false, reason: 'missing' }),
    })
    const sessions = sources.listSessions('current')
    expect(sessions.ok).toBe(true)
    if (!sessions.ok) return
    const readPreview = sources.readPreview as (
      r: unknown, s: AbortSignal, o?: { readonly messageId?: string },
    ) => Promise<{ ok: boolean; turn?: { turn: number; text: string } }>
    const preview = await readPreview(
      sessions.value[0]!,
      new AbortController().signal,
      { messageId: 'msg-turn-1' },
    )
    expect(preview.ok).toBe(true)
    expect(preview.turn?.turn).toBe(1)
    expect(preview.turn?.text).toContain('第一轮答复')
    expect(preview.turn?.text).not.toContain('最新答复')
    expect(seenRequests[0]?.maxMessages).toBeGreaterThanOrEqual(200)
  })

  // 负例留证 2026-12-04：BUG-485 —— projectContextSessions 未排除已归档与工坊会话，导致无关历史挤占 CONTEXT_CANDIDATE_CAP=8 名额 ⇒ 本用例红；修复后绿。BUG-485
  it('BUG-485：projectContextSessions 排除非当前的已归档与工坊会话，不挤占 8 条候选名额', () => {
    const rows = [
      row({ sessionId: 'current', cwd: '/ws', updatedAt: 100 }),
      row({ sessionId: 'archived-1', cwd: '/ws', updatedAt: 999 }),
      row({ sessionId: 'workshop-1', cwd: '/ws', title: '[培养工坊] CEO', updatedAt: 998 }),
      row({ sessionId: 'workshop-2', cwd: '/ws', displayTitle: '[Workshop] CFO', updatedAt: 997 }),
      row({ sessionId: 'live-1', cwd: '/ws', updatedAt: 200 }),
    ]
    const projected = projectContextSessions(rows, 'current', undefined, 'zh', new Set(['archived-1']))
    expect(projected.items.map(item => item.sessionId)).toEqual(['current', 'live-1'])
    expect(projected.capped).toBe(0)
  })
})

// 负例留证 2026-12-14：BUG-684 —— 把 `parentId !== undefined` 当 subagent 时，用户分叉出来的普通根会话
// 会被标成成员并带 parentSessionId，宿主 readSessionContext 必报 origin is not subagent（红）；只认
// `origin === 'subagent'` 后绿。
describe('分叉根会话不是成员（BUG-684）', () => {
  const forkRow = row({
    sessionId: 'fork-cfo',
    parentId: 'current',
    displayTitle: '分叉的预算复核',
    projectionValues: { agentPreset: 'cfo' },
    updatedAt: 7,
  })
  it('parentId 非空但 origin 不是 subagent → member=false 且不带 parentSessionId', () => {
    const { items } = projectContextSessions([row({ sessionId: 'current', displayTitle: '当前', updatedAt: 10 }), forkRow], 'current')
    const item = items.find(entry => entry.sessionId === 'fork-cfo')
    expect(item?.member).toBe(false)
    expect(item?.role).toBe('cfo')
    expect(item?.ref.parentSessionId).toBeUndefined()
    expect(item?.ref.mode).toBeUndefined()
  })
})

// 2026-12-14 覆盖率补齐：以下用例钉的是「证据缺席时的降级」与「行的展示名回落」，
// 都是近期 bug-fix 带进来、但还没有用例走过的分支；实现语义不变（只补证据）。
// 负例留证 2026-12-14：展示名只认 displayTitle、catalog 短标签被无条件归一到空、或 title 为空也塞 label
// ⇒ 对应用例红。无 parentId 的子代理行没有可断言的差异（早退与继续读回落成同一形状），
// 这里钉的是「成员但不带父引用」这个返回形状本身。
describe('成员证据缺席时的降级（覆盖率补齐）', () => {
  const leadMap = row({
    sessionId: 'lead-map',
    displayTitle: '映射会',
    updatedAt: 10,
    projectionValues: {
      agentPreset: 'ceo',
      subagentCatalog: [
        { id: 'child-plain', mode: 'unknown' },
        { id: 'child-tag', name: 'tech-lead', mode: 'one-shot' },
      ],
    },
  })

  it('成员无角色证据 ⇒ 无 role；catalog 未知短标签原样作角色；无 parentId 仍算成员但不带父引用', () => {
    const items = projectContextSessions([
      leadMap,
      row({ sessionId: 'child-plain', displayTitle: '无标签', origin: 'subagent', parentId: 'lead-map', projectionValues: {}, updatedAt: 9 }),
      row({ sessionId: 'child-tag', displayTitle: '标签会话', origin: 'subagent', parentId: 'lead-map', projectionValues: {}, updatedAt: 8 }),
      row({ sessionId: 'child-preset', displayTitle: '自带 preset', origin: 'subagent', parentId: 'lead-map', projectionValues: { agentPreset: 'cfo' }, updatedAt: 7 }),
      row({ sessionId: 'orphan-child', displayTitle: '孤儿成员', origin: 'subagent', projectionValues: { agentPreset: 'cfo' }, updatedAt: 6 }),
    ], 'lead-map').items
    const plain = items.find(item => item.sessionId === 'child-plain')
    expect(plain?.member).toBe(true)
    expect(plain?.role).toBeUndefined()
    expect(plain?.ref).toMatchObject({ parentSessionId: 'lead-map', mode: 'unknown' })
    // 短标签不是已知席位 → 原样作标签，而不是缩成空。
    const tag = items.find(item => item.sessionId === 'child-tag')
    expect(tag?.role).toBe('tech-lead')
    expect(tag?.ref).toMatchObject({ parentSessionId: 'lead-map', mode: 'one-shot' })
    // parent 在行内但 catalog/team 没登记它 ⇒ 仍按直接子代理受理，角色回落子会话自己的 agentPreset。
    const preset = items.find(item => item.sessionId === 'child-preset')
    expect(preset?.role).toBe('cfo')
    expect(preset?.ref).toMatchObject({ parentSessionId: 'lead-map', mode: 'unknown' })
    // BUG-1230：没有 parentId 的子代理行（host 必然以 parent !== caller 拒收）不进 picker。
    expect(items.find(item => item.sessionId === 'orphan-child')).toBeUndefined()
  })

  it('父会话已归档 ⇒ 子会话即使自身未归档也不进候选', () => {
    const ids = projectContextSessions([
      row({ sessionId: 'current', displayTitle: '当前', updatedAt: 10 }),
      row({ sessionId: 'archived-parent', displayTitle: '归档父', updatedAt: 9 }),
      row({ sessionId: 'child-of-archived', displayTitle: '子会话', origin: 'subagent', parentId: 'archived-parent', updatedAt: 8 }),
    ], 'current', undefined, 'zh', new Set(['archived-parent'])).items.map(item => item.sessionId)
    expect(ids).toEqual(['current'])
  })

  it('展示标题为空 ⇒ 回落历史标题，再回落 sessionId；两者都空则 ref 不带 label', () => {
    const items = projectContextSessions([
      row({ sessionId: 'current', displayTitle: '当前', updatedAt: 10 }),
      row({ sessionId: 'with-title', displayTitle: '', title: '历史标题', updatedAt: 9 }),
      row({ sessionId: 'no-title', displayTitle: '', updatedAt: 8 }),
      row({ sessionId: 'empty-both', displayTitle: '', title: '', updatedAt: 7 }),
    ], 'current').items
    expect(items.find(item => item.sessionId === 'with-title')?.title).toBe('历史标题')
    expect(items.find(item => item.sessionId === 'no-title')?.title).toBe('no-title')
    const empty = items.find(item => item.sessionId === 'empty-both')
    expect(empty?.title).toBe('')
    // 空标签不如没有：不往 ref 里塞空字符串。
    expect(empty?.ref).not.toHaveProperty('label')
  })

  it('targetRole 只给根会话加权：成员命中角色也不提前，两个根按 updatedAt 倒序', () => {
    const ids = projectContextSessions([
      row({ sessionId: 'current', displayTitle: '当前', updatedAt: 10 }),
      row({ sessionId: 'cfo-a', displayTitle: '预算 A', projectionValues: { agentPreset: 'cfo' }, updatedAt: 4 }),
      row({ sessionId: 'cfo-b', displayTitle: '预算 B', projectionValues: { agentPreset: 'cfo' }, updatedAt: 3 }),
      row({ sessionId: 'cfo-member', displayTitle: '成员预算', origin: 'subagent', parentId: 'current', projectionValues: { agentPreset: 'cfo' }, updatedAt: 6 }),
    ], 'current', 'cfo').items.map(item => item.sessionId)
    expect(ids).toEqual(['current', 'cfo-a', 'cfo-b', 'cfo-member'])
  })
})

describe('contextRowsFromStore：sessions.list byId → 候选行', () => {
  it('有值的可选字段才带出；缺省字段不造空壳；projectionValues 原样透传', () => {
    const full: ClientSessionSummaryLike = {
      id: 'full',
      title: '历史标题',
      displayTitle: '展示标题',
      cwd: '/company',
      parentId: 'lead-1',
      origin: 'subagent',
      running: true,
      blank: false,
      updatedAt: 7,
      projectionValues: { agentPreset: 'cfo' },
    }
    const bare: ClientSessionSummaryLike = { id: 'bare', displayTitle: '标准', running: false, blank: true, updatedAt: 3 }
    expect(contextRowsFromStore({ full, bare })).toEqual([
      {
        sessionId: 'full',
        title: '历史标题',
        displayTitle: '展示标题',
        cwd: '/company',
        parentId: 'lead-1',
        origin: 'subagent',
        running: true,
        blank: false,
        updatedAt: 7,
        projectionValues: { agentPreset: 'cfo' },
      },
      { sessionId: 'bare', displayTitle: '标准', running: false, blank: true, updatedAt: 3 },
    ])
  })
})

// 2026-12-14 覆盖率补齐：预览读与索引读的失败面。这些分支决定了「没读到」时
// 用户看到的是哪句话——不是异常兜底的花样，而是「空快照 / 没快照 / 抛错」三种可分辨结论。
describe('预览读与索引读的失败面（覆盖率补齐）', () => {
  it('snapshot 之前的非 snapshot 帧被跳过；snapshot 缺 records 视为空', async () => {
    const seen: string[] = []
    const follow: FollowLike = async function* () {
      seen.push('event')
      yield { type: 'event' }
      seen.push('snapshot')
      yield { type: 'snapshot' }
    }
    const result = await readSessionPreview(follow, { ref: 'session-1' }, new AbortController().signal)
    expect(seen).toEqual(['event', 'snapshot'])
    expect(result.ok).toBe(false)
    // 快照到了但没有文字事件：说「只有工具调用」，不是「没读到」。
    expect(result.problem).toContain('可能只有工具调用')
  })

  it('只发非 snapshot 帧就结束 ⇒ 短文案（不谎称有工具调用）', async () => {
    const follow: FollowLike = async function* () { yield { type: 'event' } }
    const result = await readSessionPreview(follow, { ref: 'session-1' }, new AbortController().signal)
    expect(result.ok).toBe(false)
    expect(result.problem).toBe('这段会话没有可用的文字背景。')
  })

  it('子代理地址缺 mode ⇒ 按 unknown 发请求', async () => {
    let address: unknown
    const follow: FollowLike = async function* (request) {
      address = request.address
      yield { type: 'snapshot' }
    }
    const result = await readSessionPreview(follow, { ref: 'child-1', parentSessionId: 'parent-1' }, new AbortController().signal)
    expect(address).toEqual({ kind: 'subagent', parentSessionId: 'parent-1', childSessionId: 'child-1', mode: 'unknown' })
    expect(result.ok).toBe(false)
  })

  it('follow 直接抛错 ⇒ 读失败并带原因（Error 与非 Error 两态），不误报成超时', async () => {
    const boom: FollowLike = async function* () { throw new Error('network down') }
    const first = await readSessionPreview(boom, { ref: 'session-1' }, new AbortController().signal)
    expect(first.ok).toBe(false)
    expect(first.timeout).toBeUndefined()
    expect(first.problem).toContain('network down')
    const offline: FollowLike = async function* () { throw 'offline' }
    const second = await readSessionPreview(offline, { ref: 'session-1' }, new AbortController().signal)
    expect(second.ok).toBe(false)
    expect(second.timeout).toBeUndefined()
    expect(second.problem).toContain('offline')
  })

  it('readCatalog 抛错 ⇒ 报读不到目录并带原因（Error 与非 Error 两态）', async () => {
    const withError = await sourcesWithCatalogReader(async () => { throw new Error('disk full') }).listDeliverables('current', new AbortController().signal)
    expect(withError.ok).toBe(false)
    if (!withError.ok) expect(withError.problem).toContain('disk full')
    const withString = await sourcesWithCatalogReader(async () => { throw 'offline' }).listDeliverables('current', new AbortController().signal)
    expect(withString.ok).toBe(false)
    if (!withString.ok) expect(withString.problem).toContain('offline')
  })
})


// 负例留证 2026-12-21：BUG-863 —— rowCwdOf 只上溯一跳丢 depth-2 子代理；归档父会话隐藏活着的 side/fork。
describe('BUG-863：上下文候选深度继承与 fork 独立', () => {
  it('BUG-863：归档父会话不隐藏 side/fork；picker 只收 host 会接受的直接子代理', () => {
    const rows = [
      row({ sessionId: 'current', cwd: '/company' }),
      row({ sessionId: 'root', cwd: '/company' }),
      row({ sessionId: 'mid', cwd: '', origin: 'subagent', parentId: 'root' }),
      row({ sessionId: 'leaf', cwd: '', origin: 'subagent', parentId: 'mid' }),
    ]
    // current=root：直接子 mid 仍能经 parent 继承 cwd 入候选；grandchild leaf 的 parent 不是 caller，被 host 拒 ⇒ 不列。
    const direct = projectContextSessions(rows, 'root').items.map(i => i.sessionId)
    expect(direct).toContain('mid')
    expect(direct).not.toContain('leaf')
    const fork = row({ sessionId: 'fork-side', cwd: '/company', origin: 'side', parentId: 'archived-root' })
    const res = projectContextSessions(
      [row({ sessionId: 'current', cwd: '/company' }), fork],
      'current', undefined, 'zh', new Set(['archived-root']),
    )
    expect(res.items.some(i => i.sessionId === 'fork-side')).toBe(true)
  })
})

// 负例留证 2026-12-21：BUG-913 —— projectContextSessions 只查直接 parentId，已归档子代理的孙代仍进候选。
describe('BUG-913：已归档祖先的孙代被过滤', () => {
  it('BUG-913：已归档祖先链上的孙代不再进候选', () => {
    const rows = [
      row({ sessionId: 'cur', cwd: '/ws', updatedAt: 100 }),
      row({ sessionId: 'gp', origin: 'subagent', parentId: 'cur', cwd: '/ws', updatedAt: 99 }),
      row({ sessionId: 'p', origin: 'subagent', parentId: 'gp', cwd: '/ws', updatedAt: 98 }),
      row({ sessionId: 'c', origin: 'subagent', parentId: 'p', cwd: '/ws', updatedAt: 97 }),
    ]
    const res = projectContextSessions(rows, 'cur', undefined, 'zh', new Set(['gp']))
    expect(res.items.map(item => item.sessionId)).not.toContain('c')
  })
})

// 负例留证 2026-12-22：BUG-957 —— projectContextSessions 透传超长/控制字符 displayTitle，encodeContextToken 拒收。
describe('BUG-957：label 与 role 对齐 encodeContextToken 清洗与长度上限', () => {
  it('BUG-957：超 200 码点与含控制字符标题被清洗裁剪，编码可往返', () => {
    const dirtyTitle = `头\u0000\n\u001f${'文'.repeat(250)}`
    const res = projectContextSessions([
      row({ sessionId: 'cur', cwd: '/ws', updatedAt: 100 }),
      row({ sessionId: 'other', cwd: '/ws', displayTitle: dirtyTitle, updatedAt: 99 }),
    ], 'cur')
    const ref = res.items.find(item => item.sessionId === 'other')?.ref
    expect(ref?.label).toBeDefined()
    expect(Array.from(ref?.label ?? '').length).toBeLessThanOrEqual(200)
    expect(ref?.label).not.toMatch(/[\u0000-\u001f\u007f]/)
  })
})

// 负例留证 2026-12-27：projectContextSessions 不校验 parent===current → 别的会话的子代理被列进 picker（host 必拒），BUG-1230 用例红；父过滤后绿。BUG-1230
describe('BUG-1230：背景选择器只列 host 会接受的引用（parent === 当前会话）', () => {
  it('BUG-1230：非当前会话 parent 的子会话不出现在 picker；当前会话的直接子代理仍在', () => {
    const rows = [
      row({ sessionId: 'root-a', cwd: '/ws', updatedAt: 3 }),
      row({ sessionId: 'root-b', cwd: '/ws', updatedAt: 4 }),
      row({ sessionId: 'child-a', cwd: '/ws', origin: 'subagent', parentId: 'root-a', updatedAt: 5 }),
      row({ sessionId: 'child-b', cwd: '/ws', origin: 'subagent', parentId: 'root-b', updatedAt: 6 }),
    ]
    const ids = projectContextSessions(rows, 'root-b').items.map(item => item.sessionId)
    expect(ids).toContain('root-a')
    expect(ids).toContain('child-b')
    expect(ids).not.toContain('child-a')
  })
})
