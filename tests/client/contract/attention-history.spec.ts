/**
 * 跨会话挂起审批重建的 keyless 判据（BUG-292 的 A 路线）。
 *
 * 为什么单独一条：这条路径的全部难点在「游标」——`session/page` 的 `throughSeq` 必须是有效游标，
 * 先用一个越过头部的请求探出来（成功取末条 seq / 失败读 `past cursor N`），再取一页。判据钉三件事：
 * 探游标两种形态都对、`asked`/`decided` 配对只留「问了没答」、单会话读失败只少那一份不整体失败。
 */
import { describe, expect, it } from 'vitest'
import type { SessionPage, SessionPageRequest } from '@deepseek-ai/dsh-api-session-controller/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { asSessionId } from '../../support/typed-client-fixtures.ts'
import {
  HISTORY_PAGE_MESSAGES,
  buildPendingHistoryPlan,
  createCoalescedSessionPageFace,
  createSessionPageCoalescer,
  historyCandidates,
  isAttentionItemInWorkspace,
  readPendingAcrossSessions,
  readSessionEvents,
  subagentHistoryTargetsBounded,
  type SessionPageFace,
} from '../../../packages/company-pack/src/client/contract/attention-history.ts'

const asked = (id: string) => ({ type: 'approval/asked', time: 100, data: { id, toolName: 'request_signoff', reason: '双签' } })
const decided = (id: string) => ({ type: 'approval/decided', time: 200, data: { id, outcome: 'rejected' } })

/** 造一个 page 面：probe 形态可控，正式页返回给定事件。 */
function face(options: {
  readonly probe?: { ok: true; cursor: number } | { ok: false; message: string }
  readonly events?: readonly unknown[]
  readonly failFull?: boolean
}): SessionPageFace {
  return (async (request: SessionPageRequest) => {
    if (request.maxMessages === 1) {
      if (options.probe?.ok === false) return { ok: false, error: { message: options.probe.message } }
      const cursor = options.probe?.ok === true ? options.probe.cursor : 0
      return { ok: true, value: { records: [{ type: 'event', event: { type: 'turn/start', seq: cursor, time: 1, data: {} } }], hasMore: false } }
    }
    if (options.failFull === true) return { ok: false, error: { message: 'boom' } }
    const events = options.events ?? []
    return { ok: true, value: { records: events.map((event, index) => ({ type: 'event', event: { ...(event as object), seq: index + 1 } })), hasMore: false } }
  }) as SessionPageFace
}

// 负例留证 2026-11-21：把探游标那一步改成固定失败后 `vitest run tests/client/contract/attention-history.spec.ts` 4 failed / 1 passed（重建不出任何挂起项）；
// 还原后 5/5 绿。BUG-292
describe('跨会话挂起审批重建（BUG-292）', () => {
  it('探游标：成功时取末条 seq，据此取一页', async () => {
    const calls: Array<number | undefined> = []
    const base = face({ probe: { ok: true, cursor: 7 }, events: [asked('a1')] })
    const events = await readSessionEvents(async (request, signal) => { calls.push(request.throughSeq); return base(request, signal) }, 'session-b')
    expect(calls).toEqual([Number.MAX_SAFE_INTEGER, 7])
    expect(events?.events.map(event => event.type)).toContain('approval/asked')
  })

  it('探游标：vendor 报 past cursor N 或 0.2.2 session history cut ... exceeds N 时用 N', async () => {
    const calls: Array<number | undefined> = []
    const base = face({ probe: { ok: false, message: 'session page through seq 9007199254740991 is past cursor 42' }, events: [] })
    await readSessionEvents(async (request, signal) => { calls.push(request.throughSeq); return base(request, signal) }, 'session-b')
    expect(calls).toEqual([Number.MAX_SAFE_INTEGER, 42])

    const calls022: Array<number | undefined> = []
    const base022 = face({ probe: { ok: false, message: 'session history cut 9007199254740991 exceeds 16' }, events: [] })
    await readSessionEvents(async (request, signal) => { calls022.push(request.throughSeq); return base022(request, signal) }, 'session-c')
    expect(calls022).toEqual([Number.MAX_SAFE_INTEGER, 16])

    const empty022 = await readSessionEvents(
      async () => ({ ok: false, error: { message: 'session history cut 9007199254740991 exceeds -1' } }),
      'session-empty',
    )
    expect(empty022).toEqual({ events: [], windowTruncated: false })

    const emptyOkProbe = await readSessionEvents(
      async () => ({ ok: true as const, value: { records: [], hasMore: false } }),
      'session-empty-ok',
    )
    expect(emptyOkProbe).toEqual({ events: [], windowTruncated: false })

    const malformedNonEmptyProbe = await readSessionEvents(
      async () => JSON.parse('{"ok":true,"value":{"records":[{"event":{}}],"hasMore":false}}') as Awaited<ReturnType<SessionPageFace>>,
      'session-malformed-probe',
    )
    expect(malformedNonEmptyProbe).toBeUndefined()
  })

  it('别的会话里 asked 未 decided ⇒ 重建出一条挂起项，jumpTo 指那条会话', async () => {
    const rebuilt = await readPendingAcrossSessions(face({ events: [asked('a1')] }), ['session-b'])
    expect(rebuilt.items).toHaveLength(1)
    expect(rebuilt.items[0]?.jumpTo).toBe('session-b')
    expect(rebuilt.items[0]?.kind).toBe('approval')
    expect(rebuilt.failed).toBe(0)
  })

  it('asked + decided 同一 id ⇒ 不出现（只留问了没答）', async () => {
    const rebuilt = await readPendingAcrossSessions(face({ events: [asked('a1'), decided('a1')] }), ['session-b'])
    expect(rebuilt.items).toHaveLength(0)
  })

  it('单条会话读失败只少那一份，不影响其它会话', async () => {
    const ok = face({ events: [asked('a1')] })
    const bad = face({ failFull: true })
    const rebuilt = await readPendingAcrossSessions(async (request, signal) => ((request.address as { sessionId?: string }).sessionId === 'session-ok' ? ok(request, signal) : bad(request, signal)), ['session-bad', 'session-ok'])
    expect(rebuilt.items).toHaveLength(1)
    expect(rebuilt.failed).toBe(1)
    expect(rebuilt.items[0]?.jumpTo).toBe('session-ok')
  })
})

// 边界必须可见：`[]` 分不清「没有挂起」与「读不到 / 窗口外」。
// 结果态把三件事一起带回来：扫到几个、失败几个、有没有会话被窗口截断。
// 负例留证 2026-11-22：把 window 强制为 'none' 后 `vitest run tests/client/contract/attention-history.spec.ts
// tests/client/tabs/attention-tab.spec.ts` 2 failed（窗口提示与全失败错误行）；还原后 18/18 绿。BUG-304/305
describe('跨会话重建的边界（BUG-304）', () => {
  // 恰好一页 ≠ 还有更早。判据只看 vendor 的 hasMore。
  // 负例留证 2026-11-23：窗口判据改回 `>= HISTORY_PAGE_MESSAGES` 后本用例 failure（恰好一页被误报）。BUG-332
  it('恰好一页且 hasMore=false ⇒ window=none（完整历史，不误报）（BUG-332）', async () => {
    const events = Array.from({ length: HISTORY_PAGE_MESSAGES }, (_, i) => ({ type: 'turn/start', time: i, data: { i } }))
    const rebuilt = await readPendingAcrossSessions(face({ events }), ['session-b'])
    expect(rebuilt.window).toBe('none')
  })

  it('hasMore=true ⇒ window=some（真的还有更早）', async () => {
    const events = Array.from({ length: 3 }, (_, i) => ({ type: 'turn/start', time: i, data: { i } }))
    const rebuilt = await readPendingAcrossSessions(async (request, signal) => {
      const result = await face({ events })(request, signal)
      if (request.maxMessages === 1 || !result.ok) return result
      return { ok: true as const, value: { ...result.value, hasMore: true } }
    }, ['session-b'])
    expect(rebuilt.window).toBe('some')
  })

  it('没拿满 ⇒ window=none（读完了）', async () => {
    const rebuilt = await readPendingAcrossSessions(face({ events: [asked('a1')] }), ['session-b'])
    expect(rebuilt.window).toBe('none')
  })

  it('全部读失败 ⇒ failed=N、items 空（面板据此说「读不到」而不是「没有」）', async () => {
    const bad = face({ failFull: true })
    const rebuilt = await readPendingAcrossSessions(bad, ['s1', 's2'])
    expect(rebuilt.items).toHaveLength(0)
    expect(rebuilt.failed).toBe(2)
    expect(rebuilt.scanned).toBe(0)
  })
})

// fail-closed（BUG-323）：当前会话 cwd 未解析时**一个都不扫**——过去把「未知」当「都匹配」，
// 别的 workspace 的挂起审批会出现在本工作区的待办里（越界）。同时带回候选边界（BUG-318）。
// 负例留证 2026-11-22：把过滤改回 fail-open（cwd 未知 ⇒ 都匹配）后 `vitest run tests/client/contract/attention-history.spec.ts
// tests/client/tabs/attention-tab.spec.ts` 3 failed（越界）。BUG-323
describe('historyCandidates：fail-closed 与候选边界（BUG-323/318）', () => {
  const sessions = {
    current: { id: 'current', cwd: '/ws/a', updatedAt: 9 },
    same1: { id: 'same1', cwd: '/ws/a', updatedAt: 5 },
    same2: { id: 'same2', cwd: '/ws/a', updatedAt: 4 },
    other: { id: 'other', cwd: '/ws/b', updatedAt: 8 },
    child: { id: 'child', cwd: '/ws/a', origin: 'subagent', updatedAt: 7 },
  }

  it('cwd 已解析 ⇒ 只取同工作区、排除自己与 subagent', () => {
    const picked = historyCandidates(sessions, 'current', 20)
    expect(picked.ok).toBe(true)
    if (picked.ok) expect([...picked.items].sort()).toEqual(['same1', 'same2'])
  })

  it('duty- 前缀会话跨 cwd 仍是候选（供 owner 私有工作区发现值班待答）', () => {
    const picked = historyCandidates({
      ...sessions,
      duty1: { id: 'duty-abc-g1', cwd: '/ws/duty', updatedAt: 10 },
    }, 'current', 20)
    expect(picked.ok).toBe(true)
    if (picked.ok) expect(picked.items).toContain('duty-abc-g1')
  })

  it('当前会话 cwd 缺失 ⇒ 不扫（不是「都匹配」）', () => {
    const unknown = historyCandidates({ current: { id: 'current' }, same1: sessions.same1, other: sessions.other }, 'current', 20)
    expect(unknown).toEqual({ ok: false, reason: 'workspace-unknown' })
  })

  it('当前会话根本不在清单里 ⇒ 同样不扫', () => {
    expect(historyCandidates({ same1: sessions.same1 }, 'current', 20).ok).toBe(false)
  })

  it('候选超上限 ⇒ 带 total/capped（面板说「还有 N 个会话没扫」）', () => {
    const many = { current: sessions.current, ...Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`s${String(i)}`, { id: `s${String(i)}`, cwd: '/ws/a', updatedAt: i }])) }
    const picked = historyCandidates(many, 'current', 2)
    expect(picked.ok).toBe(true)
    if (picked.ok) {
      expect(picked.items).toHaveLength(2)
      expect(picked.total).toBe(5)
      expect(picked.capped).toBe(3)
      expect(picked.truncated).toBe(true)
    }
  })
})

// 补齐候选函数的分支（coverage ratchet 只升不降）：updatedAt 缺失、origin 显式 undefined。
describe('historyCandidates：形状边角', () => {
  it('updatedAt 缺失按 0 排；非 subagent 的 origin 都算 root', () => {
    const picked = historyCandidates({
      current: { id: 'current', cwd: '/ws' },
      a: { id: 'a', cwd: '/ws' },
      b: { id: 'b', cwd: '/ws', updatedAt: 5, origin: 'root' },
      child: { id: 'child', cwd: '/ws', origin: 'subagent' },
    }, 'current', 10)
    expect(picked.ok).toBe(true)
    if (picked.ok) expect(picked.items).toEqual(['b', 'a'])
  })
})

describe('historyCandidates：cwd 为空串也当「未解析」', () => {
  it('cwd: "" ⇒ 不扫（与 undefined 同待遇）', () => {
    expect(historyCandidates({ current: { id: 'current', cwd: '' }, other: { id: 'other', cwd: '/ws' } }, 'current', 20).ok).toBe(false)
  })
})

describe('historyCandidates：排序两侧都可能缺 updatedAt', () => {
  it('a 与 b 都缺 updatedAt ⇒ 按 0 比较，不抛', () => {
    const picked = historyCandidates({
      current: { id: 'current', cwd: '/ws' },
      x: { id: 'x', cwd: '/ws' },
      y: { id: 'y', cwd: '/ws' },
    }, 'current', 10)
    expect(picked.ok && picked.items.length).toBe(2)
  })
})

describe('cursorFromError：错误对象没有 message 时按「探不到游标」处理', () => {
  it('page 失败且无 message ⇒ undefined（读不到这条会话，不猜游标）', async () => {
    const events = await readSessionEvents(async () => ({ ok: false as const, error: {} }), 'session-x')
    expect(events).toBeUndefined()
  })

  // 负例留证 2026-12-04：① 若 cursorFromError 只认非负 \d+ 且 cursor < 0 直接返 undefined ⇒ 空会话 past cursor -1 计入 failed（BUG-458 红）；
  // ② 若不从 subagentCatalog 组装 SubagentAddress ⇒ subagent 挂起项在跨会话扫描中隐身（BUG-450 红）。BUG-458 BUG-450
  it('BUG-458：0 事件空白会话返回 past cursor -1 按空历史收口（failed=0），historyCandidates 跳过 blank:true', async () => {
    const blankPage: SessionPageFace = async () => ({
      ok: false as const,
      error: { message: 'session page through seq 9007199254740991 is past cursor -1' },
    })
    const read = await readSessionEvents(blankPage, 'blank-1')
    expect(read).toEqual({ events: [], windowTruncated: false })
    const summary = await readPendingAcrossSessions(blankPage, ['blank-1'])
    expect(summary).toEqual({ items: [], asksCapped: 0, scanned: 1, failed: 0, window: 'none' })

    const picked = historyCandidates({
      current: { id: 'current', cwd: '/ws/a', updatedAt: 10 },
      blankOne: { id: 'blankOne', cwd: '/ws/a', updatedAt: 9, blank: true },
      warmOne: { id: 'warmOne', cwd: '/ws/a', updatedAt: 8, blank: false },
    }, 'current', 20)
    expect(picked).toEqual({ ok: true, items: ['warmOne'], total: 1, capped: 0, truncated: false })
  })

  it('BUG-450：subagentHistoryTargetsBounded 为子会话构造 { kind: "subagent" } 地址并可重建未决 ask_user_question', async () => {
    const targets = subagentHistoryTargetsBounded(
      {
        ceo: { id: 'ceo', cwd: '/ws/a', updatedAt: 10 },
        otherRoot: { id: 'otherRoot', cwd: '/ws/b', updatedAt: 10 },
      },
      {
        ceo: {
          values: {
            subagentCatalog: [
              { id: 'child-q-1', createdAt: 1, mode: 'continuable', label: 'Researcher A' },
              { id: 'ext-1', createdAt: 2, mode: 'external', external: true, label: 'External' },
            ],
          },
        },
        otherRoot: {
          values: {
            subagentCatalog: [{ id: 'other-child', createdAt: 1, mode: 'one-shot', label: 'Other' }],
          },
        },
      },
      ['ceo'],
    ).items
    expect(targets).toEqual([
      {
        id: 'child-q-1',
        label: 'Researcher A',
        address: { kind: 'subagent', parentSessionId: 'ceo', childSessionId: 'child-q-1', mode: 'continuable' },
      },
    ])

    const asksPage = (async (req: SessionPageRequest) => {
      if (req.address.kind !== 'subagent') return { ok: false, error: { message: 'subagent Sessions require their durable parent address' } }
      if (req.throughSeq === Number.MAX_SAFE_INTEGER) {
        return { ok: true, value: { records: [{ type: 'event', event: { type: 'turn/start', seq: 2, time: 1, data: {} } }], hasMore: false } }
      }
      return {
        ok: true,
        value: {
          records: [
            {
              type: 'event',
              event: {
                seq: 1,
                type: 'tool/call',
                time: 100,
                data: {
                  callId: 'sub-q-1',
                  name: 'ask_user_question',
                  arguments: JSON.stringify({ questions: [{ header: 'Scope', question: 'Confirm API?' }] }),
                },
              },
            },
            {
              type: 'event',
              event: {
                seq: 2,
                type: 'tool/result',
                time: 101,
                data: { message: { toolCallId: 'sub-q-1', content: [{ type: 'text', text: JSON.stringify({ pending: true }) }] } },
              },
            },
          ],
          hasMore: false,
        },
      }
    }) as SessionPageFace
    const rebuilt = await readPendingAcrossSessions(asksPage, targets)
    expect(rebuilt.failed).toBe(0)
    expect(rebuilt.items).toMatchObject([
      { kind: 'question', jumpTo: 'child-q-1', id: 'sub-q-1', what: 'Confirm API?' },
    ])
  })

  // 负例留证 2026-12-04：BUG-473 —— subagentHistoryTargets 回退路径只读不存在的 parentSessionId ⇒ 客户端仅有真实 parentId 时漏掉所有未进 catalog 的子代理，红；
  // 改为 parentId 优先后绿。
  it('BUG-473：subagentHistoryTargetsBounded 在 subagentCatalog 缺失时识别客户端真实 parentId 字段', () => {
    const targets = subagentHistoryTargetsBounded(
      {
        ceo: { id: 'ceo', cwd: '/ws/a', updatedAt: 10 },
        'child-by-parentId': { id: 'child-by-parentId', origin: 'subagent', parentId: 'ceo' },
      },
      undefined,
      ['ceo'],
    ).items
    expect(targets).toEqual([
      {
        id: 'child-by-parentId',
        address: { kind: 'subagent', parentSessionId: 'ceo', childSessionId: 'child-by-parentId', mode: 'unknown' },
      },
    ])
  })

  // 负例留证 2026-12-05：BUG-540 —— readPendingAcrossSessions 对 subagent 目标仅留裸 jumpTo 且无 resolveAttentionOpenTarget ⇒ 未加载 Lead 下点击子代理待办抛
  // unknown session，红；附带 targetSession 并解析结构化地址后绿。
  it('BUG-540：readPendingAcrossSessions 与 resolveAttentionOpenTarget 为跨会话子代理保留父子地址与 mode', async () => {
    const page = (async (req: SessionPageRequest) => {
      if (req.throughSeq === Number.MAX_SAFE_INTEGER) {
        return { ok: true, value: { records: [{ type: 'event', event: { seq: 1, time: 100 } }], hasMore: false } }
      }
      return {
        ok: true,
        value: {
          records: [{
            type: 'event',
            event: {
              seq: 1,
              type: 'approval/asked',
              time: 100,
              data: { id: 'apr-b-1', toolName: 'request_signoff', reason: 'Approve B' },
            },
          }],
          hasMore: false,
        },
      }
    }) as SessionPageFace
    const rebuilt = await readPendingAcrossSessions(page, [{
      id: 'child-b',
      address: { kind: 'subagent', parentSessionId: asSessionId('lead-b'), childSessionId: asSessionId('child-b'), mode: 'continuable' },
    }])
    expect(rebuilt.items[0]?.targetSession).toEqual({
      parentSessionId: 'lead-b',
      childSessionId: 'child-b',
      mode: 'continuable',
    })
    const { resolveAttentionOpenTarget } = await import('../../../packages/company-pack/src/client/contract/attention-history.ts')
    expect(resolveAttentionOpenTarget(rebuilt.items[0]!, {})).toEqual({
      parentSessionId: 'lead-b',
      childSessionId: 'child-b',
      mode: 'continuable',
    })
  })

  // 负例留证 2026-12-07：BUG-621 —— resolveAttentionOpenTarget 仅看 direct.parentId 而不区分普通分叉与真子代理 ⇒ 点击普通分叉待办构造出 SubagentAddress 触发
  // subagent/unauthorized 红；过滤后返回普通根会话 SessionId 即绿。BUG-621
  it('BUG-621：普通分叉（origin!==subagent 且不在 subagentCatalog）按普通根会话跳转，不包成 SubagentAddress', async () => {
    const { resolveAttentionOpenTarget } = await import('../../../packages/company-pack/src/client/contract/attention-history.ts')
    const forkUndefined = resolveAttentionOpenTarget(
      { jumpTo: 'fork-old' },
      {
        lead: { id: 'lead', projectionValues: { subagentCatalog: [] } },
        'fork-old': { id: 'fork-old', parentId: 'lead' },
      },
    )
    expect(forkUndefined).toBe('fork-old')

    const forkHuman = resolveAttentionOpenTarget(
      { jumpTo: 'fork-human' },
      {
        lead: { id: 'lead', projectionValues: { subagentCatalog: [] } },
        'fork-human': { id: 'fork-human', origin: 'human', parentId: 'lead' },
      },
    )
    expect(forkHuman).toBe('fork-human')

    // 真子代理仍然返回结构化 SubagentAddress
    const realSub = resolveAttentionOpenTarget(
      { jumpTo: 'real-sub' },
      {
        lead: { id: 'lead', projectionValues: { subagentCatalog: [{ id: 'real-sub', mode: 'one-shot' }] } },
        'real-sub': { id: 'real-sub', origin: 'subagent', parentId: 'lead' },
      },
    )
    expect(realSub).toEqual({ parentSessionId: 'lead', childSessionId: 'real-sub', mode: 'one-shot' })
  })

  // 负例留证 2026-12-07：BUG-624 —— subagentHistoryTargets 只做 1 跳父集扫描 ⇒ depth-2 孙子代理永远漏扫、停批假零红；改成有界防环 BFS 展开至 depth-2+ 后绿。BUG-624
  it('BUG-624：subagentHistoryTargetsBounded 经有界防环 BFS 发现 depth-2 孙子代理（catalog 与 byId 双路径）', () => {
    const targets = subagentHistoryTargetsBounded(
      {
        lead: {
          id: 'lead',
          cwd: '/ws/a',
          updatedAt: 10,
          projectionValues: { subagentCatalog: [{ id: 'vp-eng', mode: 'continuable', label: 'VP-Eng' }] },
        },
        'vp-eng': {
          id: 'vp-eng',
          origin: 'subagent',
          parentId: 'lead',
          projectionValues: { subagentCatalog: [{ id: 'grand-cat', mode: 'one-shot', label: '专员' }] },
        },
        'grand-byid': { id: 'grand-byid', origin: 'subagent', parentId: 'vp-eng' },
      },
      undefined,
      ['lead'],
    ).items
    expect(targets.map(t => t.id)).toContain('vp-eng')
    expect(targets.find(t => t.id === 'grand-cat')?.address).toEqual({
      kind: 'subagent',
      parentSessionId: 'vp-eng',
      childSessionId: 'grand-cat',
      mode: 'one-shot',
    })
    expect(targets.find(t => t.id === 'grand-byid')?.address).toEqual({
      kind: 'subagent',
      parentSessionId: 'vp-eng',
      childSessionId: 'grand-byid',
      mode: 'unknown',
    })
  })
})

describe('session/page 冷读请求合并（seeded-rpc-budget）', () => {
  const emptyPage: SessionPage = { records: [], hasMore: false }
  const reqFor = (sessionId: string, throughSeq = 10, maxMessages = 1): SessionPageRequest => ({
    address: { kind: 'session', sessionId: sessionId as SessionId },
    throughSeq,
    maxMessages,
  })

  it('并发相同请求合并为 1 次底层调用，固定游标 TTL 内复用、过期后重发', async () => {
    let calls = 0
    let clock = 1_000
    let finishFirst: ((value: { readonly ok: true; readonly value: SessionPage }) => void) | undefined
    const raw: SessionPageFace = () => {
      calls += 1
      if (calls === 1) {
        return new Promise((resolve) => { finishFirst = resolve })
      }
      return Promise.resolve({ ok: true, value: emptyPage })
    }
    const coalesced = createCoalescedSessionPageFace(raw, { ttlMs: 1_000, now: () => clock })
    const p1 = coalesced(reqFor('s1'))
    const p2 = coalesced(reqFor('s1'))
    await Promise.resolve()
    expect(calls).toBe(1)
    finishFirst?.({ ok: true, value: emptyPage })
    const [r1, r2] = await Promise.all([p1, p2])
    expect(r1).toEqual({ ok: true, value: emptyPage })
    expect(r2).toEqual({ ok: true, value: emptyPage })

    clock = 1_500
    expect(await coalesced(reqFor('s1'))).toEqual({ ok: true, value: emptyPage })
    expect(calls).toBe(1)

    clock = 2_001
    expect(await coalesced(reqFor('s1'))).toEqual({ ok: true, value: emptyPage })
    expect(calls).toBe(2)
  })

  it('不同 address（含 subagent）、throughSeq、beforeSeq、maxMessages、turnWindow 不串键，并按 128 上限淘汰最旧条目', async () => {
    let calls = 0
    const raw: SessionPageFace = () => {
      calls += 1
      return Promise.resolve({ ok: true, value: emptyPage })
    }
    const coalesced = createCoalescedSessionPageFace(raw, { ttlMs: 5_000, now: () => 0 })
    const subA: SessionPageRequest = {
      address: { kind: 'subagent', parentSessionId: 'p1' as SessionId, childSessionId: 'c1' as SessionId, mode: 'continuable' },
      throughSeq: 10,
      maxMessages: 1,
    }
    const subB: SessionPageRequest = {
      address: { kind: 'subagent', parentSessionId: 'p1' as SessionId, childSessionId: 'c1' as SessionId, mode: 'one-shot' },
      throughSeq: 10,
      maxMessages: 1,
    }
    await coalesced(reqFor('s1', 10, 1))
    await coalesced(reqFor('s2', 10, 1))
    await coalesced(reqFor('s1', 11, 1))
    await coalesced(reqFor('s1', 10, 2))
    await coalesced({ ...reqFor('s1', 10, 1), beforeSeq: 5 })
    await coalesced({ ...reqFor('s1', 10, 1), turnWindow: { minMessages: 1, minTurns: 1 } })
    await coalesced({ ...reqFor('s1', 10, 1), turnWindow: { minMessages: 2, minTurns: 1 } })
    await coalesced(subA)
    await coalesced(subB)
    expect(calls).toBe(9)

    for (let i = 0; i < 126; i += 1) {
      await coalesced(reqFor(`evict-${String(i)}`, 1, 1))
    }
    // 最早的 s1/10/1 已被淘汰，重调应重新触发底层 RPC
    await coalesced(reqFor('s1', 10, 1))
    expect(calls).toBe(136)
  })

  // 负例留证 2026-12-24：若回退为单函数忽略 signal 或只清 waiter 不 abort 底层 controller，
  // 所有等待者 abort 后底层 signal 仍为 false 且残留 inflight 会污染后续重试。
  it('单个调用方 abort 不影响并发等待者且不取消底层；全部 abort 取消底层并清理 inflight，rejection 正确清理', async () => {
    let calls = 0
    let lastSignal: AbortSignal | undefined
    let finish: ((value: { readonly ok: true; readonly value: SessionPage }) => void) | undefined
    let failNext: ((reason: unknown) => void) | undefined
    const raw: SessionPageFace = (_req, sig) => {
      calls += 1
      lastSignal = sig
      return new Promise((resolve, reject) => {
        finish = resolve
        failNext = reject
      })
    }
    const coalesced = createCoalescedSessionPageFace(raw, { ttlMs: 5_000, now: () => 0 })
    const preAborted = new AbortController()
    preAborted.abort()
    expect(await coalesced(reqFor('s1'), preAborted.signal)).toEqual({ ok: false, error: { message: 'aborted' } })
    expect(calls).toBe(0)

    const c1 = new AbortController()
    const c2 = new AbortController()
    const p1 = coalesced(reqFor('s1'), c1.signal)
    const p2 = coalesced(reqFor('s1'), c2.signal)
    await Promise.resolve()
    expect(calls).toBe(1)
    const firstSignal = lastSignal
    c1.abort()
    expect(await p1).toEqual({ ok: false, error: { message: 'aborted' } })
    expect(firstSignal?.aborted).toBe(false)
    finish?.({ ok: true, value: emptyPage })
    expect(await p2).toEqual({ ok: true, value: emptyPage })

    // 全部等待者 abort：底层 signal 被取消，且旧请求稍后完成不写入 recent
    const c3 = new AbortController()
    const c4 = new AbortController()
    const p3 = coalesced(reqFor('s2'), c3.signal)
    const p4 = coalesced(reqFor('s2'), c4.signal)
    await Promise.resolve()
    expect(calls).toBe(2)
    const abortedUnderlying = lastSignal
    c3.abort()
    expect(abortedUnderlying?.aborted).toBe(false)
    c4.abort()
    expect(await p3).toEqual({ ok: false, error: { message: 'aborted' } })
    expect(await p4).toEqual({ ok: false, error: { message: 'aborted' } })
    expect(abortedUnderlying?.aborted).toBe(true)
    finish?.({ ok: true, value: emptyPage })
    await Promise.resolve()

    // 新请求重新发起 RPC；模拟底层抛出非 Error 字符串也会清理 inflight
    const rejPromise = coalesced(reqFor('s2'), new AbortController().signal)
    await Promise.resolve()
    expect(calls).toBe(3)
    failNext?.('raw-boom')
    await expect(rejPromise).rejects.toThrow('raw-boom')

    const errPromise = coalesced(reqFor('s2'), new AbortController().signal)
    await Promise.resolve()
    expect(calls).toBe(4)
    failNext?.(new Error('net-down'))
    await expect(errPromise).rejects.toThrow('net-down')
  })

  // 负例留证 2026-12-24（BLOCKER-1）：vendor RemoteNamespaceService.page 每次属性读取都返回新闭包；
  // 旧 WeakMap(raw) 100% miss 导致 3 处组件各自建缓存（RPC=3），改为共享 createSessionPageCoalescer 后合并为 1。
  it('createSessionPageCoalescer 对每次读取都返回新闭包的 getter 仍跨包装器合并，且 clear() 中断并发并清空缓存', async () => {
    let calls = 0
    let lastSignal: AbortSignal | undefined
    let finish: ((value: { readonly ok: true; readonly value: SessionPage }) => void) | undefined
    const backend: SessionPageFace = (_req, sig) => {
      calls += 1
      lastSignal = sig
      return new Promise((resolve) => { finish = resolve })
    }
    const remoteSession = {} as { page: SessionPageFace }
    Object.defineProperty(remoteSession, 'page', {
      configurable: true,
      get() {
        return (req: SessionPageRequest, sig?: AbortSignal) => backend(req, sig)
      },
    })
    expect(remoteSession.page).not.toBe(remoteSession.page)

    const coalescer = createSessionPageCoalescer({ ttlMs: 5_000, now: () => 1_000 })
    const w1 = coalescer.wrap(remoteSession.page)
    const w2 = coalescer.wrap(remoteSession.page)
    const w3 = coalescer.wrap(remoteSession.page)
    const [p1, p2, p3] = [w1(reqFor('s1')), w2(reqFor('s1')), w3(reqFor('s1'))]
    await Promise.resolve()
    expect(calls).toBe(1)
    finish?.({ ok: true, value: emptyPage })
    expect(await Promise.all([p1, p2, p3])).toEqual([
      { ok: true, value: emptyPage },
      { ok: true, value: emptyPage },
      { ok: true, value: emptyPage },
    ])

    // clear() 后再调应重发，且 clear() 前挂起的在途请求完成后不写入 recent
    coalescer.clear()
    const staleInflight = w1(reqFor('s1'))
    await Promise.resolve()
    expect(calls).toBe(2)
    const clearedSignal = lastSignal
    coalescer.clear()
    expect(clearedSignal?.aborted).toBe(true)
    finish?.({ ok: true, value: emptyPage })
    await staleInflight
    const freshAfterClear = w2(reqFor('s1'))
    await Promise.resolve()
    expect(calls).toBe(3)
    finish?.({ ok: true, value: emptyPage })
    await freshAfterClear
  })

  // 负例留证 2026-12-24（BLOCKER-2）：旧实现对可变 HEAD 探测（MAX_SAFE_INTEGER / 缺省 throughSeq）与 { ok: false }
  // 也做 1500ms TTL 缓存，导致 pulse 触发的 300ms 内重扫读回旧事件并毒化瞬时失败重试。
  it('HEAD 游标探测与 { ok: false } 瞬时失败绝不进 TTL 缓存，并发 HEAD 探测仍合并为 1 次 RPC', async () => {
    let clock = 1_000
    let seq = 0
    const log: SessionPage['records'][number][] = [
      { type: 'event', event: { seq: 0, type: 'session/start', time: 1, data: {} } },
    ]
    let headCalls = 0
    let finishHead: ((value: { readonly ok: true; readonly value: SessionPage }) => void) | undefined
    const backend: SessionPageFace = (request) => {
      const throughSeq = request.throughSeq
      if (throughSeq === undefined || throughSeq === Number.MAX_SAFE_INTEGER) {
        headCalls += 1
        if (throughSeq === undefined && finishHead !== undefined) {
          return new Promise((resolve) => { finishHead = resolve })
        }
        const tail = log.at(-1)
        return Promise.resolve({ ok: true, value: { records: tail === undefined ? [] : [tail], hasMore: false } })
      }
      const records = log.filter(r => r.event.seq <= throughSeq)
      return Promise.resolve({ ok: true, value: { records, hasMore: false } })
    }
    const coalesced = createCoalescedSessionPageFace(backend, { ttlMs: 1_500, now: () => clock })
    const scan1 = await readSessionEvents(coalesced, 's1')
    expect(scan1?.events).toHaveLength(1)

    seq += 1
    log.push({
      type: 'event',
      event: { seq, type: 'approval/asked', time: 2, data: { id: 'a1', toolName: 'request_signoff', reason: 'r' } },
    })
    clock = 1_300
    const scan2 = await readSessionEvents(coalesced, 's1')
    expect(scan2?.events).toHaveLength(2)
    expect(headCalls).toBe(2)

    // 省略 throughSeq 的 HEAD 请求同样不入 recent，但并发时合并为 1 次 RPC
    const omitReq: SessionPageRequest = { address: { kind: 'session', sessionId: 's1' as SessionId }, maxMessages: 1 }
    finishHead = () => {}
    const h1 = coalesced(omitReq)
    const h2 = coalesced(omitReq)
    await Promise.resolve()
    expect(headCalls).toBe(3)
    const tail = log.at(-1)
    finishHead({ ok: true, value: { records: tail === undefined ? [] : [tail], hasMore: false } })
    await Promise.all([h1, h2])
    finishHead = undefined
    await coalesced(omitReq)
    expect(headCalls).toBe(4)

    // 瞬时 { ok: false } 绝不缓存，TTL 内立刻重试能成功
    let failOnceCalls = 0
    const flakyFace: SessionPageFace = () => {
      failOnceCalls += 1
      if (failOnceCalls === 1) return Promise.resolve({ ok: false, error: { message: 'timeout' } })
      return Promise.resolve({ ok: true, value: emptyPage })
    }
    const flaky = createCoalescedSessionPageFace(flakyFace, { ttlMs: 5_000, now: () => 1_000 })
    expect((await flaky(reqFor('s-err', 5, 10))).ok).toBe(false)
    expect((await flaky(reqFor('s-err', 5, 10))).ok).toBe(true)
    expect(failOnceCalls).toBe(2)
  })
})

// 负例留证 2026-12-25：catalog 迟到补上 mode/label 后三处失效键仍只编 id@revision → 不重跑、用过期地址扫历史。
//   BUG-1146 修复前红，修复后绿。
describe('R8-F9 BUG-1146 history invalidation key includes subagent address', () => {
  it('BUG-1146：catalog mode unknown→continuable 或 label 变化时历史扫描键必须变化', async () => {
    const mod = await import('../../../packages/company-pack/src/client/contract/attention-history.ts')
    const historyTargetsKey = (mod as Record<string, unknown>)['historyTargetsKey']
    expect(typeof historyTargetsKey).toBe('function')
    if (typeof historyTargetsKey !== 'function') return
    const keyOf = historyTargetsKey as (targets: readonly unknown[]) => string
    const mk = (mode: string, label?: string) => ({
      root: {
        id: 'root',
        origin: 'main',
        projectionValues: {
          subagentCatalog: [label === undefined ? { id: 'kid', mode } : { id: 'kid', mode, label }],
        },
      },
      kid: { id: 'kid', origin: 'subagent', parentSessionId: 'root' },
    })
    const cold = subagentHistoryTargetsBounded(mk('unknown'), {}, ['root'], new Set<string>()).items
    const live = subagentHistoryTargetsBounded(mk('continuable', 'CFO'), {}, ['root'], new Set<string>()).items
    expect(keyOf(cold)).not.toBe(keyOf(live))
    const relabel = subagentHistoryTargetsBounded(mk('continuable', 'CFO-2'), {}, ['root'], new Set<string>()).items
    expect(keyOf(relabel)).not.toBe(keyOf(live))
  })
})

describe('historyTargetsKey 与默认固定游标缓存 TTL（seeded-rpc-budget）', () => {
  it('historyTargetsKey 对相同目标集合重排顺序保持不变', async () => {
    const { historyTargetsKey } = await import('../../../packages/company-pack/src/client/contract/attention-history.ts')
    const subA = {
      id: 'kid-a',
      address: { kind: 'subagent' as const, parentSessionId: 'root-1' as SessionId, childSessionId: 'kid-a' as SessionId, mode: 'continuable' as const },
      label: 'CFO',
    }
    expect(historyTargetsKey(['root-1', 'root-2', subA])).toBe(historyTargetsKey([subA, 'root-2', 'root-1']))
  })

  it('默认 TTL 对不可变固定游标保留超过 1.5s 并在 30s 后失效，HEAD 探测仍每次直达后端', async () => {
    const origNow = Date.now
    let clock = 10_000
    Date.now = () => clock
    try {
      let pinnedCalls = 0
      let headCalls = 0
      const backend: SessionPageFace = (request) => {
        if (request.throughSeq === Number.MAX_SAFE_INTEGER) {
          headCalls += 1
          return Promise.resolve({
            ok: true,
            value: { records: [{ type: 'event', event: { seq: 5, type: 'session/start', time: 1, data: {} } }], hasMore: false },
          })
        }
        pinnedCalls += 1
        return Promise.resolve({ ok: true, value: { records: [], hasMore: false } })
      }
      const coalesced = createSessionPageCoalescer().wrap(backend)
      const pinnedReq: SessionPageRequest = {
        address: { kind: 'session', sessionId: 's-ttl' as SessionId },
        throughSeq: 5,
        maxMessages: HISTORY_PAGE_MESSAGES,
      }
      const headReq: SessionPageRequest = {
        address: { kind: 'session', sessionId: 's-ttl' as SessionId },
        throughSeq: Number.MAX_SAFE_INTEGER,
        maxMessages: 1,
      }
      await coalesced(pinnedReq)
      await coalesced(headReq)
      expect(pinnedCalls).toBe(1)
      expect(headCalls).toBe(1)

      clock = 12_000
      await coalesced(pinnedReq)
      await coalesced(headReq)
      expect(pinnedCalls).toBe(1)
      expect(headCalls).toBe(2)

      clock = 40_001
      await coalesced(pinnedReq)
      await coalesced(headReq)
      expect(pinnedCalls).toBe(2)
      expect(headCalls).toBe(3)
    } finally {
      Date.now = origNow
    }
  })
})

describe('C1: buildPendingHistoryPlan & isAttentionItemInWorkspace', () => {
  it('excludes blank base sessions, encodes subagent target identity in pulseKey, and reports workspaceUnknown', () => {
    const emptyPlan = buildPendingHistoryPlan({ byId: {}, baseId: undefined, cap: 10, excludedIds: new Set() })
    expect(emptyPlan.targets).toEqual([])

    const blankPlan = buildPendingHistoryPlan({
      byId: {
        blankRoot: { id: 'blankRoot', cwd: '/ws/a', blank: true, updatedAt: 10 },
        peer: { id: 'peer', cwd: '/ws/a', updatedAt: 9 },
      },
      baseId: 'blankRoot',
      cap: 10,
      excludedIds: new Set(),
    })
    expect(blankPlan.ids).toEqual(['peer'])
    expect(blankPlan.workspaceUnknown).toBe(false)

    const unknownPlan = buildPendingHistoryPlan({
      byId: { noCwd: { id: 'noCwd', updatedAt: 5 } },
      baseId: 'noCwd',
      cap: 10,
      excludedIds: new Set(),
    })
    expect(unknownPlan.workspaceUnknown).toBe(true)
    expect(unknownPlan.ids).toEqual(['noCwd'])

    const planV1 = buildPendingHistoryPlan({
      byId: {
        lead: {
          id: 'lead',
          cwd: '/ws/a',
          projectionValues: {
            companySessionPulse: { revision: 2 },
            subagentCatalog: [{ id: 'kid', mode: 'one-shot', label: 'Draft' }],
          },
        },
      },
      baseId: 'lead',
      cap: 10,
      excludedIds: new Set(),
    })
    const planV2 = buildPendingHistoryPlan({
      byId: {
        lead: {
          id: 'lead',
          cwd: '/ws/a',
          projectionValues: {
            companySessionPulse: { revision: 2 },
            subagentCatalog: [{ id: 'kid', mode: 'continuable', label: 'VP' }],
          },
        },
      },
      baseId: 'lead',
      cap: 10,
      excludedIds: new Set(),
    })
    expect(planV1.pulseKey).not.toBe(planV2.pulseKey)
  })

  it('keeps catalog-only subagents in workspace and fails closed for unknown sessions', () => {
    const snapshot = {
      byId: {
        lead: {
          id: 'lead',
          cwd: '/ws/a',
          projectionValues: { subagentCatalog: [{ id: 'kid-a', mode: 'continuable' }] },
        },
        other: { id: 'other', cwd: '/ws/b' },
      },
      projectionsBySession: {},
    }
    expect(isAttentionItemInWorkspace(snapshot, { kind: 'approval', jumpTo: 'kid-a' }, '/ws/a')).toBe(true)
    expect(isAttentionItemInWorkspace(snapshot, { kind: 'approval', jumpTo: 'ghost' }, '/ws/a')).toBe(false)
    expect(isAttentionItemInWorkspace(snapshot, { kind: 'approval', jumpTo: 'other' }, '/ws/a')).toBe(false)
    expect(isAttentionItemInWorkspace(snapshot, { kind: 'completion', jumpTo: 'ghost' }, '/ws/a')).toBe(true)
    expect(isAttentionItemInWorkspace(snapshot, { kind: 'approval', jumpTo: 'duty-1' }, '/ws/a')).toBe(true)
    expect(isAttentionItemInWorkspace(snapshot, { kind: 'approval', jumpTo: 'ghost' }, undefined)).toBe(true)
  })
})

// 负例留证 2026-12-27：subagentHistoryTargets 只限深度、没有总 cap → 25 个子代理全部成为 pageHistory 目标，BUG-1249 用例红；bounded 截到 20 并回传 capped=5 后绿。BUG-1249
/** Round 3 · B1-b 子代理历史扫描目标总上限（BUG-1249）。 */
describe('B1-b · subagentHistoryTargetsBounded 总上限与 capped（BUG-1249）', () => {
  it('BUG-1249：25 个 catalog 子代理在 cap=20 下只回 20 个目标，capped=5，total=25', () => {
    const catalog = Array.from({ length: 25 }, (_, i) => ({
      id: `child-${String(i)}`,
      mode: 'continuable',
      label: `子代理 ${String(i)}`,
    }))
    const byId = {
      root: { id: 'root' as SessionId, cwd: '/ws', updatedAt: 1, projectionValues: { subagentCatalog: catalog } },
    }
    const bounded = subagentHistoryTargetsBounded(byId, {}, ['root'], undefined, 20)
    expect(bounded.items).toHaveLength(20)
    expect(bounded.capped).toBe(5)
    expect(bounded.total).toBe(25)
    expect(bounded.truncated).toBe(true)
    expect(subagentHistoryTargetsBounded(byId, {}, ['root'], undefined).items).toHaveLength(25)
  })

  it('BUG-1249：未超上限时 capped=0；总上限不是按层截的', () => {
    const catalog = Array.from({ length: 3 }, (_, i) => ({ id: `child-${String(i)}`, mode: 'one-shot' }))
    const byId = {
      root: { id: 'root' as SessionId, cwd: '/ws', updatedAt: 1, projectionValues: { subagentCatalog: catalog } },
    }
    const bounded = subagentHistoryTargetsBounded(byId, {}, ['root'], undefined, 20)
    expect(bounded.items).toHaveLength(3)
    expect(bounded.capped).toBe(0)
    expect(bounded.truncated).toBe(false)
    expect(subagentHistoryTargetsBounded(byId, {}, ['root'], undefined, Number.NaN)).toEqual({
      items: [],
      total: 3,
      capped: 3,
      truncated: true,
    })
    expect(subagentHistoryTargetsBounded(byId, {}, ['root'], undefined, Number.NEGATIVE_INFINITY)).toEqual({
      items: [],
      total: 3,
      capped: 3,
      truncated: true,
    })
  })

  it('W1A：excludeIds 跳过根会话且 7 层子代理链在 MAX_SUBAGENT_DEPTH(6) 处截停', () => {
    type ChainRow = {
      id: string
      cwd: string
      updatedAt: number
      projectionValues: { subagentCatalog: Array<{ id: string; mode: string }> }
    }
    const chainById: Record<string, ChainRow> = {}
    for (let d = 0; d <= 7; d++) {
      chainById[`n-${String(d)}`] = {
        id: `n-${String(d)}`,
        cwd: '/ws',
        updatedAt: d,
        projectionValues: d < 7 ? { subagentCatalog: [{ id: `n-${String(d + 1)}`, mode: 'continuable' }] } : { subagentCatalog: [] },
      }
    }
    expect(subagentHistoryTargetsBounded(chainById, {}, ['n-0'], new Set(['n-0'])).items).toEqual([])
    const bounded = subagentHistoryTargetsBounded(chainById, {}, ['n-0'], undefined, 20)
    expect(bounded.items.map(t => t.id)).toEqual(['n-1', 'n-2', 'n-3', 'n-4', 'n-5', 'n-6'])
    expect(bounded.capped).toBe(0)
  })
})
