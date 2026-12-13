/**
 * 培养背景客户端数据面的 keyless 判据（D1=A / D2=A）：
 * 候选会话的角色标签（根 = agentPreset，成员 = parent 的 agentTeam，不 follow Lead）、
 * 成品目录复用、预览读只取第一帧即 return（不拉第二帧 = 不触发 cold promote）。
 */
import type { WorkspaceTextRead } from '../../../packages/company-pack/src/client/contract/cultivation-data.ts'
import { describe, expect, it } from 'vitest'
import {
  contextSessionLabel,
  makeCultivationContextSources,
  projectContextDeliverables,
  projectContextSessions,
  readSessionPreview,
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
    const { items: projected } = projectContextSessions(rows, 'current')
    expect(projected[0]?.sessionId).toBe('current')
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
  const follow: FollowLike = async function* () { yield { type: 'snapshot', records: [] } }
  const sources = (read: (sessionId: string, signal: AbortSignal) => Promise<WorkspaceTextRead>) => makeCultivationContextSources({
    getSessions: () => [row({ sessionId: 'current' })],
    follow,
    readCatalog: read,
  })

  it('读失败 ⇒ 点名原因', async () => {
    const s = sources(async () => ({ ok: false, reason: 'boom' }))
    const result = await s.listDeliverables('current', new AbortController().signal)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.problem).toContain('boom')
  })

  it('读到了但没读完 ⇒ 报「超出读取上限」，不解析半个文件', async () => {
    const s = sources(async () => ({ ok: true, eof: false, text: '{"schema":1,"entries":[' }))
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
