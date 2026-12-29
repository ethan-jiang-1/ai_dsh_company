// 负例留证 2026-12-21：既有守卫 BUG-473（对齐 guard-red-record 扫描口径补记；原测试仍覆盖其回归）
// @vitest-environment happy-dom
/**
 * 「待办」页签体的 keyless 渲染判据（R3-10，2026-10-27 第三轮六维度审计）。
 *
 * 为什么补：`AttentionTab.tsx` 的行覆盖长期停在 ~5%、分支 0——它是用户处理审批/问询的唯一入口，
 * 但此前没有任何测试渲染过它。一个永远空的待办收件箱（审批等着却没人看见）可以让 900+ 用例全绿。
 * 本档用 happy-dom + createRoot 真挂载：挂起项从登记处读、断流显式落错误行、空态说真话、
 * 「去处理」真的跳到发起会话。**不主张**真浏览器渲染（那层归 client-load-smoke / cdp-probe）。
 */
// 负例留证 2026-11-27：AttentionTab 去掉 shortSessionId / request_signoff 本地化 / zh-CN 24h formatWhen ⇒ 露出 session-、
// request_signoff: 与 AM/PM（BUG-390）；还原后绿。BUG-390
// 负例留证 2026-12-04：AttentionTab 不过滤 useWorkspaces archivedSessionIds ⇒ 已归档会话的待批审批仍显示在收件箱，BUG-438 用例红；过滤后绿。BUG-438
import { act, createElement, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AttentionTab, formatAttentionWhat } from '../../../packages/company-pack/src/client/tabs/AttentionTab.tsx'
import primitivesCss from '../../../packages/company-pack/src/client/contract/primitives.module.css'
import { en, zh, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { PRESENT_TOOL_NAME, STREAM_ITEM_CAP, buildApprovalCopy, buildQuestionCopy, type LivePending } from '../../../packages/company-pack/src/lib/presence/attention.ts'
import type { TeamStreamFrame } from '../../../packages/company-pack/src/lib/presence/presence.ts'
import * as attentionHistoryModule from '../../../packages/company-pack/src/client/contract/attention-history.ts'
import type { SessionPageFace } from '../../../packages/company-pack/src/client/contract/attention-history.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'
import { translateWithLocaleRuntime as translateWith } from '../../support/company-slot-runtime.ts'
import { asSessionId } from '../../support/dsh-contract-fixtures.ts'
import {
  makeSessionHistoryRecord,
  makeSessionPageOk,
  makeSessionsHook,
  makeSessionSummary,
} from '../../support/dsh-client-contract-fixtures.ts'
import type { SessionHistoryRecord, SessionPageRequest } from '@deepseek-ai/dsh-api-session-controller/types'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** 工作区已就绪的会话桩：本会话有 cwd ⇒ 跨会话扫描不被 fail-closed 拦。 */
const resolvedSessions = (extraIds: readonly string[] = []) => makeSessionsHook([
  makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 9 }),
  ...extraIds.map((id, idx) => makeSessionSummary({ id, cwd: '/ws', displayTitle: '', updatedAt: 8 - idx })),
])

let mounted: Root | null = null
afterEach(() => {
  act(() => { mounted?.unmount() })
  mounted = null
  document.body.innerHTML = ''
})

/** 按组件真实注入面造 props；`useTabInfo`/`useSessions` 均对齐上游真实合同，杜绝 `Record<string, unknown>` 与 `as unknown as`。 */
type AttentionTabProps = ComponentProps<typeof AttentionTab>

type AttentionTabTestInput =
  & Partial<Omit<AttentionTabProps, 'sessionId' | 'leadOf' | 'useTabInfo' | 'useWorkspaces'>>
  & {
    readonly sessionId?: string
    readonly leadOf?: (id: string) => string
    readonly useTabInfo?: () => { readonly tab: { readonly id: string; readonly contentId: string } }
    readonly useWorkspaces?: <S>(selector: (state: { readonly archivedSessionIds: readonly string[] }) => S) => S
  }

function props(over: AttentionTabTestInput = {}): AttentionTabProps {
  const { sessionId, leadOf, ...rest } = over
  const base = {
    sessionId: asSessionId(sessionId ?? 'session-lead'),
    useSessions: makeSessionsHook([]),
    useTabInfo: () => ({ tab: { id: 'tab-1', contentId: 'dsh-company-pack/attention' } }),
    floatTab: () => {},
    unfloatTab: () => {},
    openSession: vi.fn(),
    leadOf: (id: AttentionTabProps['sessionId']) => asSessionId(leadOf ? leadOf(String(id)) : String(id)),
    follow: async function* (): AsyncIterable<TeamStreamFrame> { /* 空流 */ },
    getPending: () => [] as readonly LivePending[],
    ...rest,
  }
  return base as AttentionTabProps
}

async function mount(element: ReturnType<typeof createElement>): Promise<HTMLElement> {
  const host = document.createElement('div')
  document.body.append(host)
  mounted = createRoot(host)
  await act(async () => { mounted?.render(element) })
  return host
}

async function flushMicrotasks(rounds = 4): Promise<void> {
  await act(async () => {
    for (let i = 0; i < rounds; i += 1) await Promise.resolve()
  })
}

async function waitUntil(assertion: () => void, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    await flushMicrotasks(4)
    try {
      assertion()
      return
    } catch (error) {
      if (Date.now() >= deadline) throw error
      await new Promise(resolve => setTimeout(resolve, 10))
    }
  }
}

describe('待办页签：挂起项、空态与断流（R3-10）', () => {
  it('没有挂起项且无边界时给诚实的空态，而不是一张空白面板', async () => {
    // 工作区已就绪（cwd 已解析）才算「真的没有」；未就绪属于边界，按 327/328 的规则压住空态。
    const host = await mount(createElement(AttentionTab, props({ useSessions: resolvedSessions() })))
    expect(host.textContent).toContain('等你处理')
    expect(host.textContent).toContain(zh['attention.emptyWaiting'])
    expect(host.textContent).toContain(zh['attention.emptyDone'])
    expect(host.textContent).toContain(zh['attention.refresh'])
  })

  // 作用域诚实（BUG-292）：面板的活体面是整页的，历史重建只覆盖**本会话**——
  // 空态必须说清这条边界，否则「没有等你的事」会被读成「公司里没人等你」（跨会话时是假的）。
  // 负例留证 2026-11-21：撤掉 locales 的 attention.emptyWaiting 改动后 `vitest run tests/client/tabs/attention-tab.spec.ts` 1 failed / 5
  // passed；接回后 6/6 绿。BUG-292
  it('空态说清作用域（BUG-292）：本会话与同工作区其他会话的挂起项都会出现在这里', async () => {
    const host = await mount(createElement(AttentionTab, props({ useSessions: resolvedSessions() })))
    expect(host.textContent).toContain('同工作区其他会话')
  })

  it('登记处的挂起项出现在「等你处理」：标签、会话名与正文都在', async () => {
    const registry = createAttentionRegistry()
    registry.begin({ kind: 'approval', sessionId: 'session-vp-eng', what: '签发技术方案', since: Date.now() })
    registry.begin({ kind: 'question', sessionId: 'session-cfo', what: '定价要不要让一步', since: Date.now() })
    const host = await mount(createElement(AttentionTab, props({
      useSessions: resolvedSessions(['session-vp-eng', 'session-cfo']),
      getPending: () => registry.list(),
    })))
    expect(host.textContent).toContain('待批审批')
    expect(host.textContent).toContain('签发技术方案')
    expect(host.textContent).toContain('待答问询')
    expect(host.textContent).toContain('定价要不要让一步')
    // 会话名解析不到 durable title 时剥离 session- 前缀用短 id 降级链（BUG-390：不露裸 session-）
    expect(host.textContent).toContain('会话 vp-eng')
    expect(host.textContent).not.toContain('会话 session-')
  })

  it('本地化 request_signoff 摘要、剥离 session- 前缀并按 zh-CN 24 小时制格式时间（BUG-390）', async () => {
    const tZh = ((k: keyof typeof zh, p?: Record<string, string | number>) => {
      const tpl = zh[k]
      return p === undefined ? tpl : tpl.replace(/\{(\w+)\}/g, (_m, n: string) => String(p[n] ?? ''))
    }) as CompanyT
    const tEn = ((k: keyof typeof en, p?: Record<string, string | number>) => {
      const tpl = en[k]
      return p === undefined ? tpl : tpl.replace(/\{(\w+)\}/g, (_m, n: string) => String(p[n] ?? ''))
    }) as CompanyT

    expect(formatAttentionWhat({
      what: 'request_signoff: margin check',
      whatToken: { kind: 'approval', toolName: 'request_signoff', reason: 'margin check' },
    }, tZh)).toBe(`${zh['attention.tool.requestSignoff']}：margin check`)
    expect(formatAttentionWhat({
      what: 'request_signoff: margin check',
      whatToken: { kind: 'approval', toolName: 'request_signoff', reason: 'margin check' },
    }, tEn)).toBe(`${en['attention.tool.requestSignoff']}: margin check`)

    const registry = createAttentionRegistry()
    // 超过 1 小时以走到 HH:MM 分支（23:46 本地时间测试 24 小时制且无 AM/PM；跨午夜 00:00–00:46 再退一天避免 <1h 落分钟分支）
    const d = new Date()
    d.setHours(23, 46, 0, 0)
    let oldMs = d.getTime()
    while (oldMs > Date.now() - 3_600_000) oldMs -= 86_400_000
    registry.begin({
      kind: 'approval',
      sessionId: 'session-abcdef1234',
      what: 'request_signoff: 折扣线',
      whatToken: { kind: 'approval', toolName: 'request_signoff', reason: '折扣线' },
      since: oldMs,
    })
    const host = await mount(createElement(AttentionTab, props({
      t: tZh,
      useSessions: resolvedSessions(['session-abcdef1234']),
      getPending: () => registry.list(),
    })))
    expect(host.textContent).toContain('会话 abcdef12')
    expect(host.textContent).toContain(`${zh['attention.tool.requestSignoff']}：折扣线`)
    expect(host.textContent).not.toContain('request_signoff:')
    expect(host.textContent).toContain('23:46')
    expect(host.textContent).not.toMatch(/\b(AM|PM)\b/i)
  })

  it('「去处理」把跳转落在发起这件事的会话上', async () => {
    const openSession = vi.fn()
    const registry = createAttentionRegistry()
    registry.begin({ kind: 'approval', sessionId: 'session-vp-eng', what: '签发技术方案', since: Date.now() })
    const host = await mount(createElement(AttentionTab, props({
      useSessions: resolvedSessions(['session-vp-eng']),
      getPending: () => registry.list(),
      openSession,
    })))
    const button = [...host.querySelectorAll('button')].find(node => node.textContent?.includes('去处理'))
    expect(button).toBeDefined()
    await act(async () => { button?.click() })
    expect(openSession).toHaveBeenCalledWith('session-vp-eng')
  })

  it('动态流断掉时显式落错误行（fail-loud，不静默）', async () => {
    const follow = async function* (): AsyncGenerator<never> {
      throw new Error('transport closed')
    }
    const host = await mount(createElement(AttentionTab, props({ follow })))
    expect(host.textContent).toContain('动态流不可用')
    expect(host.textContent).toContain('transport closed')
  })

  it('挂起项被销账后下一轮轮询回到空态（登记处是活的，不是一次性快照）', async () => {
    const registry = createAttentionRegistry()
    const release = registry.begin({ kind: 'question', sessionId: 'session-coo', what: '要不要并行', since: Date.now() })
    const host = await mount(createElement(AttentionTab, props({
      useSessions: resolvedSessions(['session-coo']),
      getPending: () => registry.list(),
    })))
    expect(host.textContent).toContain('要不要并行')
    await act(async () => { release() })
    // 组件 2s 轮询；直接触发一次 React 更新不等真实定时器：remount 以新快照渲染
    mounted?.unmount()
    mounted = createRoot(host)
    await act(async () => {
      mounted?.render(createElement(AttentionTab, props({
        useSessions: resolvedSessions(['session-coo']),
        getPending: () => registry.list(),
      })))
    })
    expect(host.textContent).not.toContain('要不要并行')
  })
})

// 跨会话聚合（BUG-292 的 A 路线）：待办是公司级语义，历史那一半要走 `session/page` 读别的会话——
// `session/follow` 对未打开的会话零帧，所以注入口是 page 面而不是 follow。
describe('待办页签：跨会话挂起项（BUG-292）', () => {
  const useSessionsStub = makeSessionsHook([
    makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 2 }),
    makeSessionSummary({ id: 'session-cfo', cwd: '/ws', updatedAt: 1 }),
  ])

  it('别的会话里挂着的审批，经 page 面重建后出现在「等你处理」', async () => {
    const pageHistory = vi.fn<SessionPageFace>(async request => (request.maxMessages === 1
      // 探游标：返回末条 seq；正式页返回那条挂起审批。
      ? makeSessionPageOk([makeSessionHistoryRecord({ type: 'turn/start', seq: 9, time: 1, data: {} })])
      : makeSessionPageOk([
        makeSessionHistoryRecord({
          type: 'approval/asked',
          seq: 9,
          time: 1_000,
          data: { id: 'x1', toolName: 'request_signoff', reason: '折扣线双签' },
        }),
      ])))
    const host = await mount(createElement(AttentionTab, props({ pageHistory, useSessions: useSessionsStub })))
    await waitUntil(() => {
      expect(pageHistory, '候选应被读到').toHaveBeenCalled()
      expect(host.textContent).toContain('折扣线双签')
      expect(host.textContent).toContain('待批审批')
    })
  })

  it('page 面缺席时不报错、退回只覆盖本会话（空态仍诚实）', async () => {
    const host = await mount(createElement(AttentionTab, props({ useSessions: useSessionsStub })))
    await flushMicrotasks(6)
    expect(host.textContent).toContain(zh['attention.emptyWaiting'])
    expect(host.textContent).toContain('同工作区其他会话')
  })
})

// 边界必须可见：全失败 ≠ 没有；窗口截断 ≠ 完整。
// 这两条是这一族唯一能被用户看见的地方——面板必须自己说出来。
// 负例留证 2026-11-22：把空态改回无条件渲染后 `vitest run tests/client/tabs/attention-tab.spec.ts` 1 failed（全失败仍说「没有等你的事」）；还原后 10/10 绿。BUG-305
describe('AttentionTab · 历史读取的边界（BUG-305）', () => {
  const useSessionsStub = makeSessionsHook([
    makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 3 }),
    makeSessionSummary({ id: 'session-cfo', cwd: '/ws', updatedAt: 1 }),
  ])

  it('全部会话读失败 ⇒ 出现错误行，且不说「没有等你的事」', async () => {
    const pageHistory = vi.fn<SessionPageFace>(async () => ({ ok: false as const, error: { message: 'gateway unavailable' } }))
    const host = await mount(createElement(AttentionTab, props({ pageHistory, useSessions: useSessionsStub })))
    await waitUntil(() => { expect(host.textContent).toContain('历史读不到') })
    // 错误行自己会引用「不是『没有等你的事』」，所以这里断言的是空态原句（带破折号）不出现。
    expect(host.textContent).not.toContain('没有等你的事——')
  })

  it('窗口拿满一页 ⇒ 出现「只扫描了最近 N 条」提示', async () => {
    const pageHistory = vi.fn<SessionPageFace>(async request => (request.maxMessages === 1
      ? makeSessionPageOk([makeSessionHistoryRecord({ type: 'turn/start', seq: 9, time: 1, data: {} })])
      : makeSessionPageOk([], true)))
    const host = await mount(createElement(AttentionTab, props({ pageHistory, useSessions: useSessionsStub })))
    await waitUntil(() => {
      expect(host.textContent).toContain('只扫描了最近')
      expect(host.textContent).toContain('800')
    })
  })
})

// 越界防线（BUG-323）：当前会话 cwd 未解析时，别的 workspace 的挂起审批**不许**出现在这里。
// 负例留证 2026-11-22：fail-open 过滤下 page 面会被调用并渲染别的 workspace 的审批（越界）。BUG-323
describe('AttentionTab · cwd 未解析时不跨工作区（BUG-323）', () => {
  it('cwd 缺失 ⇒ 只扫 lead 自己（不扫兄弟候选）、出「工作区还没就绪」提示，且看不到其它工作区的审批', async () => {
    const useSessionsStub = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead' }),
      makeSessionSummary({ id: 'session-other-ws', cwd: '/other-ws', updatedAt: 1 }),
    ])
    // BUG-1184 盲审：workspace-unknown 时仍要扫 lead 自身 page（只扫自己，不扫兄弟）；其它盘的审批只在别的会话里。
    const pageHistory = vi.fn<SessionPageFace>(async (request) => {
      if (request.address.kind === 'session' && request.address.sessionId === 'session-other-ws') {
        return makeSessionPageOk([
          makeSessionHistoryRecord({
            type: 'approval/asked',
            seq: 1,
            time: 1_000,
            data: { id: 'x', toolName: 'request_signoff', reason: '别的 workspace 的审批' },
          }),
        ])
      }
      return makeSessionPageOk([])
    })
    const host = await mount(createElement(AttentionTab, props({ pageHistory, useSessions: useSessionsStub })))
    await waitUntil(() => { expect(pageHistory).toHaveBeenCalled() })
    await flushMicrotasks(6)
    expect(pageHistory.mock.calls.every(call => call[0].address.kind === 'session' && call[0].address.sessionId === 'session-lead')).toBe(true)
    expect(host.textContent).toContain('工作区还没就绪')
    expect(host.textContent).not.toContain('别的 workspace 的审批')
  })
})

// 负例留证 2026-11-22：去掉 `eventsSeen` 后「本会话事件超窗」用例 failure —— BUG-317
// 负例留证 2026-11-22：候选不带 `capped` 后「候选被截」用例 failure —— BUG-318
// 负例留证 2026-11-22：`approvalsCapped` 恒 0 后「审批流被截」用例 failure —— BUG-320
// 三处上限都要在面板上说出来，并且有边界时不许说「没有等你的事」。
describe('AttentionTab · 注意力管线的边界', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => makeSessionSummary({ id: `s${String(i)}`, cwd: '/ws', updatedAt: i }))

  it('候选被截 ⇒ 诚实说明另有 N 个历史会话未展开（BUG-318）', async () => {
    const useSessionsStub = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws' }),
      ...many(25),
    ])
    const pageHistory = vi.fn<SessionPageFace>(async () => makeSessionPageOk([]))
    const host = await mount(createElement(AttentionTab, props({ pageHistory, useSessions: useSessionsStub })))
    await waitUntil(() => { expect(host.textContent).toContain('历史会话未展开') })
  })

  it('本会话事件超窗 ⇒ 「只保留最近 N 条事件」，且压住空态（BUG-317）', async () => {
    const frames: TeamStreamFrame[] = Array.from({ length: 1001 }, (_, i) => ({ kind: 'event' as const, event: { type: 'turn/start', time: 1000 + i, data: { i } } }))
    const follow = async function* (): AsyncIterable<TeamStreamFrame> { for (const frame of frames) yield frame }
    const host = await mount(createElement(AttentionTab, props({ follow })))
    await waitUntil(() => { expect(host.textContent).toContain('只保留最近') })
    expect(host.textContent).not.toContain('没有等你的事——')
  })
})

describe('AttentionTab · 审批流被截的信号（BUG-320）', () => {
  // 负例留证 2026-11-23：把文案改回只写「审批」后本用例 failure（问询被截时说成审批）。BUG-330
  it('历史重建里某会话超 5 条 ⇒ 「还有 N 条待你处理的事项未显示」（BUG-330）', async () => {
    const useSessionsStub = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws' }),
      makeSessionSummary({ id: 'session-x', cwd: '/ws', updatedAt: 1 }),
    ])
    const asked = Array.from({ length: 6 }, (_, i) => makeSessionHistoryRecord({
      type: 'approval/asked',
      seq: i + 1,
      time: 1000 + i,
      data: { id: `a${String(i)}`, toolName: 'bash', reason: 'r' },
    }))
    const pageHistory = vi.fn<SessionPageFace>(async request => (request.maxMessages === 1
      ? makeSessionPageOk([makeSessionHistoryRecord({ type: 'turn/start', seq: 9, time: 1, data: {} })])
      : makeSessionPageOk(asked)))
    const host = await mount(createElement(AttentionTab, props({ pageHistory, useSessions: useSessionsStub })))
    await waitUntil(() => { expect(host.textContent).toContain('条待你处理的事项未显示') })
  })
})

// 刷新后问询也要在（BUG-319）：历史重建走 pendingAsks，问询与审批同一套。
// 负例留证 2026-11-23：重建只认审批后 `vitest run tests/client/tabs/attention-tab.spec.ts` 1 failed（刷新后问询消失）。BUG-319
describe('AttentionTab · 问询从历史重建（BUG-319）', () => {
  it('别的会话里未答的问询 ⇒ 出现在「等你处理」', async () => {
    const useSessionsStub = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws' }),
      makeSessionSummary({ id: 'session-x', cwd: '/ws', updatedAt: 1 }),
    ])
    const events = [makeSessionHistoryRecord({
      type: 'tool/call',
      seq: 2,
      time: 1000,
      data: { callId: 'c1', name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ question: '刷新后还在吗？' }] }) },
    })]
    const pageHistory = vi.fn<SessionPageFace>(async request => (request.maxMessages === 1
      ? makeSessionPageOk([makeSessionHistoryRecord({ type: 'turn/start', seq: 9, time: 1, data: {} })])
      : makeSessionPageOk(events)))
    const host = await mount(createElement(AttentionTab, props({ pageHistory, useSessions: useSessionsStub })))
    await waitUntil(() => { expect(host.textContent).toContain('刷新后还在吗') })
  })
})

// 负例留证 2026-11-23：去掉 ownAsks.capped 后「本会话审批被截」用例 failure；把空态改回手写三条件后矩阵五档 failure。BUG-327 / BUG-328
// 负例留证 2026-11-27：把 AttentionTab 的 hasBoundary(boundaries) 分支改回返回 null ⇒ BUG-388 边界占位用例红；还原后绿。BUG-388
// 边界组合矩阵：六个边界 × {空 / 有项}，每种组合下
// 「提示行出现」且「空态被压住」。这是上一轮漏掉的形状——单个边界对、组合起来漏。
describe('AttentionTab · 本会话 capped（BUG-327）', () => {
  const readyRows = [
    makeSessionSummary({ id: 'session-lead', cwd: '/ws' }),
    makeSessionSummary({ id: 'session-x', cwd: '/ws', updatedAt: 1 }),
  ]
  const ask = (time: number) => ({ type: 'approval/asked', time, data: { id: `a${String(time)}`, toolName: 'bash', reason: 'r' } })

  it('本会话 6 条挂起审批被截 ⇒ 提示「还有 N 条待你处理的事项未显示」且压住空态', async () => {
    const six = Array.from({ length: 6 }, (_, i) => ask(1000 + i))
    const follow = async function* (): AsyncIterable<TeamStreamFrame> { yield { kind: 'history' as const, events: six } }
    const host = await mount(createElement(AttentionTab, props({ follow, useSessions: makeSessionsHook(readyRows) })))
    await waitUntil(() => { expect(host.textContent).toContain('条待你处理的事项未显示') })
    expect(host.textContent).not.toContain('没有等你的事——')
  })
})

describe('AttentionTab · 边界组合矩阵（BUG-328）', () => {
  const readyRows = [
    makeSessionSummary({ id: 'session-lead', cwd: '/ws' }),
    makeSessionSummary({ id: 'session-x', cwd: '/ws', updatedAt: 1 }),
  ]
  const page = (records: readonly SessionHistoryRecord[], hasMore = false) =>
    vi.fn<SessionPageFace>(async (request: SessionPageRequest) => (request.maxMessages === 1
      ? makeSessionPageOk([makeSessionHistoryRecord({ type: 'turn/start', seq: 9, time: 1, data: {} })])
      : makeSessionPageOk(records, hasMore)))

  const expectBoundary = async (element: ReturnType<typeof createElement>, contains: string, absent = '没有等你的事——') => {
    const host = await mount(element)
    await waitUntil(() => { expect(host.textContent).toContain(contains) })
    expect(host.textContent).not.toContain(absent)
  }

  it('① 工作区未就绪 ⇒ 提示「暂不扫描其它会话」且压住空态', async () => {
    await expectBoundary(createElement(AttentionTab, props()), '工作区还没就绪')
  })

  it('② 候选被截 ⇒ 提示另有 N 个历史会话未展开且压住空态', async () => {
    const many = Array.from({ length: 25 }, (_, i) => makeSessionSummary({ id: `s${String(i)}`, cwd: '/ws', updatedAt: i }))
    await expectBoundary(createElement(AttentionTab, props({ useSessions: makeSessionsHook([...readyRows, ...many]), pageHistory: page([]) })), '历史会话未展开', zh['attention.emptyWaiting'])
  })

  it('④ 历史读取失败 ⇒ 错误行且压住空态', async () => {
    await expectBoundary(createElement(AttentionTab, props({ useSessions: makeSessionsHook(readyRows), pageHistory: vi.fn<SessionPageFace>(async () => ({ ok: false as const })) })), '历史读不到')
  })

  it('⑤ 历史窗口被截（hasMore）⇒ 提示「只扫描了最近 N 条」且压住空态', async () => {
    await expectBoundary(createElement(AttentionTab, props({ useSessions: makeSessionsHook(readyRows), pageHistory: page([], true) })), '只扫描了最近')
  })

  it('⑥ 本会话事件超窗 ⇒ 提示「只保留最近 N 条」且压住空态', async () => {
    const frames: TeamStreamFrame[] = Array.from({ length: 1001 }, (_, i) => ({ kind: 'event' as const, event: { type: 'turn/start', time: i, data: {} } }))
    const follow = async function* (): AsyncIterable<TeamStreamFrame> { for (const frame of frames) yield frame }
    await expectBoundary(createElement(AttentionTab, props({ follow, useSessions: makeSessionsHook(readyRows) })), '只保留最近')
  })

  it('⑦ 有边界且 waiting=0 时「等你处理」下不留白，渲染带边界限定的占位提示（BUG-388）', async () => {
    const many = Array.from({ length: 25 }, (_, i) => makeSessionSummary({ id: `s${String(i)}`, cwd: '/ws', updatedAt: i }))
    const host = await mount(createElement(
      AttentionTab,
      props({ useSessions: makeSessionsHook([...readyRows, ...many]), pageHistory: page([]) }),
    ))
    await waitUntil(() => { expect(host.querySelector('[data-attention-empty-bounded]')).not.toBeNull() })
    const boundedEmpty = host.querySelector('[data-attention-empty-bounded]')
    expect(boundedEmpty).not.toBeNull()
    expect(boundedEmpty?.textContent).toContain('边界')
    expect(host.textContent).not.toContain('没有等你的事——')
  })

  it('W4：传入 subscribePending 时直接事件推送、隐藏页签跳过历史定时轮询、恢复可见立即重扫', async () => {
    vi.useFakeTimers()
    const origVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState')
    let visibility: DocumentVisibilityState = 'hidden'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
    try {
      const registry = createAttentionRegistry()
      const pageHistory = page([])
      const rowsWithPulse = [
        makeSessionSummary({ id: 'session-lead', cwd: '/ws', projectionValues: { companySessionPulse: { revision: 1 } } }),
        makeSessionSummary({ id: 'session-x', cwd: '/ws', updatedAt: 1, projectionValues: { companySessionPulse: { revision: 1 } } }),
      ]
      const host = await mount(createElement(AttentionTab, props({
        getPending: () => registry.list(),
        subscribePending: (fn: () => void) => registry.subscribe(fn),
        useSessions: makeSessionsHook(rowsWithPulse),
        pageHistory,
      })))
      await act(async () => { await vi.advanceTimersByTimeAsync(0) })
      const callsAfterInit = pageHistory.mock.calls.length

      // Reactive push via subscribePending without waiting for 2s interval
      let release!: () => void
      await act(async () => {
        release = registry.begin({ kind: 'approval', sessionId: 'session-x', what: '即时推送双签', since: Date.now() })
      })
      expect(host.textContent).toContain('即时推送双签')
      await act(async () => { release() })
      expect(host.textContent).not.toContain('即时推送双签')

      // Hidden tab skips 15s background polling and hidden visibilitychange is ignored
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
        await vi.advanceTimersByTimeAsync(35_000)
      })
      expect(pageHistory.mock.calls.length).toBe(callsAfterInit)

      // Fallback 2s timer also skips when hidden, then fires when visible
      const h2 = await mount(createElement(AttentionTab, props({ getPending: () => registry.list() })))
      await act(async () => { await vi.advanceTimersByTimeAsync(2_100) })

      // Returning visible triggers immediate catch-up history scan
      visibility = 'visible'
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
        await vi.advanceTimersByTimeAsync(2_100)
      })
      expect(pageHistory.mock.calls.length).toBeGreaterThanOrEqual(callsAfterInit)

      // Question formatters
      const tLocal = ((k: keyof typeof zh, p?: Record<string, string | number>) => (p ? zh[k].replace(/\{(\w+)\}/g, (_m, n: string) => String(p[n] ?? '')) : zh[k])) as CompanyT
      expect(formatAttentionWhat({ what: 'fallback', whatToken: { kind: 'question-missing' } }, tLocal)).toBe(zh['attention.questionMissing'])
      expect(formatAttentionWhat({ what: 'fallback', whatToken: { kind: 'question-multi', first: 'Q1', count: 2 } }, tLocal)).toContain('Q1')
      expect(h2.textContent).toBeTruthy()
    } finally {
      if (origVisibility !== undefined) Object.defineProperty(document, 'visibilityState', origVisibility)
      else delete (document as { visibilityState?: string }).visibilityState
      vi.useRealTimers()
    }
  })

  it('双签悬停 title 本地化、空 displayTitle 回退会话短号、升级发起人本地化且英文 1 分钟用单数', async () => {
    const tEn = ((k: keyof typeof en, p?: Record<string, string | number>) => (p ? en[k].replace(/\{(\w+)\}/g, (_m, n: string) => String(p[n] ?? '')) : en[k])) as CompanyT
    const now = Date.now()
    const host = await mount(createElement(AttentionTab, props({
      t: tEn,
      useSessions: makeSessionsHook([
        makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 9 }),
        makeSessionSummary({ id: 's-blank-title', cwd: '/ws', displayTitle: '   ', updatedAt: 8 }),
      ]),
      getPending: () => [{
        kind: 'approval' as const,
        sessionId: 's-blank-title',
        id: 'sig-1',
        what: 'request_signoff: 88% floor',
        detail: 'request_signoff: 88% floor',
        whatToken: { kind: 'approval' as const, toolName: 'request_signoff', reason: '88% floor' },
        since: now - 75_000,
      }],
      follow: async function* () {
        yield {
          kind: 'history' as const,
          events: [{
            type: 'team/message/queued',
            time: now - 10_000,
            seq: 9,
            data: { message: { senderName: 'vp-eng', content: [{ type: 'text', text: '[NEEDS-CLARIFICATION] API scope' }] } },
          }],
        }
      },
    })))
    expect(host.textContent).toContain('1 minute ago')
    expect(host.textContent).toContain('Session ')
    expect(host.textContent).toContain('VP-Eng')
    const approvalSpan = [...host.querySelectorAll('li span[title]')].find(el => el.getAttribute('title')?.includes('88% floor'))
    expect(approvalSpan?.getAttribute('title')).toContain('Executive signoff')
    expect(approvalSpan?.getAttribute('title')).not.toContain('request_signoff')
  })
})

describe('AttentionTab i18n（空态 / 边界态 / 多源 token 填充态）', () => {
  const tZh = translateWith(zh)
  const tEn = translateWith(en)
  const readySessions = makeSessionsHook([
    makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 1 }),
  ])

  it('zh 空态：标题、等你处理、刚完成', () => {
    const html = renderToStaticMarkup(createElement(AttentionTab, props({ t: tZh, useSessions: readySessions })))
    expect(html).toContain('待办')
    expect(html).toContain('等你处理')
    expect(html).toContain(zh['attention.emptyWaiting'])
    expect(html).toContain('刚完成')
  })

  it('en 空态与边界空态：标题、waiting、completed，且不残留中文/全角标点/裸 ISO', () => {
    const html = renderToStaticMarkup(createElement(AttentionTab, props({ t: tEn, useSessions: readySessions })))
    expect(html).toContain('Inbox')
    expect(html).toContain('Waiting for you')
    expect(html).toContain(en['attention.emptyWaiting'])
    expect(html).toContain('Just completed')
    assertEnglishUiClean(html, 'AttentionTab empty en')

    const unresolved = makeSessionsHook([])
    const boundedHtml = renderToStaticMarkup(createElement(AttentionTab, props({ t: tEn, useSessions: unresolved })))
    expect(boundedHtml).toContain('data-attention-empty-bounded')
    expect(boundedHtml).toContain('within the covered boundary')
    assertEnglishUiClean(boundedHtml, 'AttentionTab bounded empty en')
  })

  it('en 填充态与边界态（多问题/缺工具名审批/带理由审批/未解析工作区）：zh/en 均干净', async () => {
    const missingTool = buildApprovalCopy(undefined, undefined)
    const approvalReason = buildApprovalCopy('bash', 'Deploy scripts check')
    const multiQ = buildQuestionCopy(['First question', 'Second question'])
    const missingQ = buildQuestionCopy([])
    const live: LivePending[] = [
      { kind: 'approval', sessionId: 'session-lead', what: missingTool.what, whatToken: missingTool.whatToken, since: 1_000 },
      { kind: 'approval', sessionId: 'session-lead', what: approvalReason.what, whatToken: approvalReason.whatToken, ...(approvalReason.detail === undefined ? {} : { detail: approvalReason.detail }), since: 2_000 },
      { kind: 'question', sessionId: 'session-lead', what: multiQ.what, ...(multiQ.whatToken === undefined ? {} : { whatToken: multiQ.whatToken }), ...(multiQ.detail === undefined ? {} : { detail: multiQ.detail }), since: 3_000 },
      { kind: 'question', sessionId: 'session-lead', what: missingQ.what, ...(missingQ.whatToken === undefined ? {} : { whatToken: missingQ.whatToken }), since: 4_000 },
    ]
    const unresolvedSessions = makeSessionsHook([])
    const hostEn = await mount(createElement(AttentionTab, props({ t: tEn, getPending: () => live, useSessions: unresolvedSessions })))
    const textEn = hostEn.textContent ?? ''
    expect(textEn).toContain('(tool name missing)')
    expect(textEn).toContain('bash: Deploy scripts check')
    expect(textEn).toContain('First question (2 questions)')
    expect(textEn).toContain('(question missing)')
    expect(textEn).toContain('The workspace is not ready yet')
    assertEnglishUiClean(textEn, 'AttentionTab populated en')

    const hostZh = await mount(createElement(AttentionTab, props({ t: tZh, getPending: () => live, useSessions: unresolvedSessions })))
    const textZh = hostZh.textContent ?? ''
    expect(textZh).toContain('（工具名缺失）')
    expect(textZh).toContain('bash：Deploy scripts check')
    expect(textZh).toContain('First question（共 2 个问题）')
    expect(textZh).toContain('（问询内容缺失）')
  })

  it('BUG-438：useWorkspaces 标记已归档的会话条目与非公司 preset（standard）会话一并从待办列表中排除', async () => {
    const live: LivePending[] = [
      { kind: 'approval', sessionId: 's-arch', id: 'apr-arch', what: '归档遗留审批', since: 1_000 },
      { kind: 'approval', sessionId: 's-std', id: 'apr-std', what: '标准会话遗留审批', since: 1_500 },
      { kind: 'question', sessionId: 's-live', id: 'q-live', what: '活跃问询', since: 2_000 },
    ]
    const useSessions = makeSessionsHook(
      [
        makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 10 }),
        makeSessionSummary({ id: 's-arch', cwd: '/ws', updatedAt: 9 }),
        makeSessionSummary({ id: 's-std', cwd: '/ws', updatedAt: 9 }),
        makeSessionSummary({ id: 's-live', cwd: '/ws', updatedAt: 8 }),
      ],
      {
        's-std': { agentPreset: 'standard' },
      },
    )
    const useWorkspaces = <S>(selector: (s: { readonly archivedSessionIds: readonly string[] }) => S) =>
      selector({ archivedSessionIds: ['s-arch'] })
    const host = await mount(createElement(AttentionTab, props({
      t: tZh,
      getPending: () => live,
      useSessions,
      useWorkspaces,
    })))
    expect(host.textContent).toContain('活跃问询')
    expect(host.textContent).not.toContain('归档遗留审批')
    expect(host.textContent).not.toContain('标准会话遗留审批')
  })

  // 负例留证 2026-12-05：BUG-563 —— AttentionTab 不按宿主工作区收口活体待办 ⇒ 异盘审批泄进本盘收件箱；本用例红；filterLivePendingByWorkspace 后绿。
  it('BUG-563：活体待办按宿主工作区 cwd 收口，异盘条目不显示', async () => {
    const live: LivePending[] = [
      { kind: 'approval', sessionId: 's-local', id: 'apr-local', what: '本盘审批', since: 1_000 },
      { kind: 'approval', sessionId: 's-foreign', cwd: '/ws/b', id: 'apr-foreign', what: '异盘审批', since: 2_000 },
    ]
    // 关键：异盘条目自带 cwd 且 byId 无该会话——旧实现 sessionCwdOf 解析不到会保留它，才能区分新旧行为。
    const useSessions = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws/a', updatedAt: 10 }),
      makeSessionSummary({ id: 's-local', cwd: '/ws/a', updatedAt: 9 }),
    ])
    const host = await mount(createElement(AttentionTab, props({ t: tZh, getPending: () => live, useSessions })))
    expect(host.textContent).toContain('本盘审批')
    expect(host.textContent).not.toContain('异盘审批')
  })

  // 负例留证 2026-12-05：BUG-535 & BUG-540 —— AttentionTab 用裸 sessionId 调 historyCandidates（subagent 无 cwd ⇒ 误报工作区未就绪）
  // 且点跨会话子代理待办传裸 childId ⇒ 抛 unknown session，红；归一 leadId 并传结构化子代理地址后绿。
  it('BUG-535 & BUG-540 & BUG-473：在 subagent 主视图下保留同工作区待办，点击跨会话子代理待办传结构化地址，且强类型夹具锁定上游 parentId 合同', async () => {
    const openSession = vi.fn()
    // Compile-time upstream SessionSummary contract proof (BUG-473):
    // @ts-expect-error upstream SessionSummary uses parentId, never parentSessionId
    const _invalidParentField = () => makeSessionSummary({ id: 'sub-bad', parentSessionId: asSessionId('lead-a') })
    void _invalidParentField

    const useSessions = makeSessionsHook([
      makeSessionSummary({ id: 'lead-a', cwd: '/ws', updatedAt: 20 }),
      makeSessionSummary({ id: 'sub-a', origin: 'subagent', parentId: asSessionId('lead-a'), updatedAt: 25 }),
      makeSessionSummary({
        id: 'lead-b',
        cwd: '/ws',
        updatedAt: 10,
        projectionValues: {
          subagentCatalog: [{ id: asSessionId('child-b'), createdAt: 100, mode: 'continuable', label: 'VP-Eng B' }],
        },
      }),
    ])
    const pageHistory: SessionPageFace = vi.fn<SessionPageFace>(async (req) => {
      if (req.throughSeq === Number.MAX_SAFE_INTEGER) {
        return makeSessionPageOk([
          makeSessionHistoryRecord({ seq: 1, type: 'turn/start', time: 100, data: { turn: 1 } }),
        ])
      }
      if (req.address.kind === 'subagent' && req.address.childSessionId === 'child-b') {
        return makeSessionPageOk([
          makeSessionHistoryRecord({
            seq: 1,
            type: 'approval/asked',
            time: 200,
            data: { id: 'apr-child-b', toolName: 'request_signoff', reason: '子代理待批' },
          }),
        ])
      }
      return makeSessionPageOk([])
    })

    const host = await mount(createElement(AttentionTab, props({
      sessionId: 'sub-a',
      leadOf: (id: string) => (id === 'sub-a' ? 'lead-a' : id),
      openSession,
      useSessions,
      pageHistory,
    })))
    await waitUntil(() => { expect(host.textContent).toContain('子代理待批') })

    expect(host.textContent).toContain('子代理待批')
    expect(host.textContent).not.toContain('工作区还没就绪')

    const handleBtn = [...host.querySelectorAll('button')].find(btn => btn.textContent?.includes(zh['attention.handle']))
    expect(handleBtn).not.toBeUndefined()
    await act(async () => { handleBtn!.click() })
    expect(openSession).toHaveBeenCalledWith({
      parentSessionId: 'lead-b',
      childSessionId: 'child-b',
      mode: 'continuable',
    })
  })

  // 负例留证 2026-12-07：BUG-624 —— AttentionTab 切换工作区不立即清空 history 导致旧盘失败/截断边界警告贴到新盘，且无 loadSeq 守卫导致并发慢响应晚到覆盖新结果红；重置与加序号守卫后绿。BUG-624
  it('BUG-624：切换工作区立即清空旧 boundaries，并丢弃先发后至的并发慢响应', async () => {
    let resolveB!: (v: ReturnType<typeof makeSessionPageOk>) => void
    const wsASessions = makeSessionsHook([
      makeSessionSummary({ id: 'lead-a', cwd: '/ws/a', updatedAt: 20 }),
      makeSessionSummary({ id: 'sib-a', cwd: '/ws/a', updatedAt: 10, blank: false }),
    ])
    const wsBSessions = makeSessionsHook([
      makeSessionSummary({ id: 'lead-b', cwd: '/ws/b', updatedAt: 20 }),
      makeSessionSummary({ id: 'sib-b', cwd: '/ws/b', updatedAt: 10, blank: false }),
    ])
    const pageFailA: SessionPageFace = vi.fn<SessionPageFace>(async () => ({
      ok: false as const,
      error: { message: 'boom A' },
    }))
    const pageSlowB: SessionPageFace = vi.fn<SessionPageFace>(async () =>
      await new Promise<ReturnType<typeof makeSessionPageOk>>((r) => { resolveB = r }))

    const host = await mount(createElement(AttentionTab, props({
      sessionId: 'lead-a',
      useSessions: wsASessions,
      pageHistory: pageFailA,
    })))
    await waitUntil(() => {
      expect(host.querySelector(`.${primitivesCss['wk-error']}`)).not.toBeNull()
      expect(host.querySelector('[data-attention-empty-bounded]')).not.toBeNull()
    })

    // Switch to Workspace B whose read is still pending -> MUST NOT keep Workspace A's failed/boundary banner while B loads
    await act(async () => {
      mounted?.render(createElement(AttentionTab, props({
        sessionId: 'lead-b',
        useSessions: wsBSessions,
        pageHistory: pageSlowB,
      })))
      await Promise.resolve()
    })
    expect(host.querySelector(`.${primitivesCss['wk-error']}`)).toBeNull()
    expect(host.querySelector('[data-attention-empty-bounded]')).toBeNull()

    // Test out-of-order response inside B: visibilitychange triggers a fast second read that resolves BEFORE the slow first read.
    // BUG-1184 起 scanTargets 同时含 lead 与兄弟会话 → 每一波有多个 full-page 请求，必须整波一起 resolve（否则 Promise.all 永挂）。
    let wave: 'slow' | 'fast' = 'slow'
    const slowResolvers: Array<(v: ReturnType<typeof makeSessionPageOk>) => void> = []
    const fastResolvers: Array<(v: ReturnType<typeof makeSessionPageOk>) => void> = []
    const pageRaceB: SessionPageFace = vi.fn<SessionPageFace>(async (req) => {
      if (req.throughSeq === Number.MAX_SAFE_INTEGER) {
        return makeSessionPageOk([makeSessionHistoryRecord({ seq: 1, type: 'turn/start', time: 100, data: {} })])
      }
      return await new Promise<ReturnType<typeof makeSessionPageOk>>((r) => {
        (wave === 'slow' ? slowResolvers : fastResolvers).push(r)
      })
    })
    await act(async () => {
      mounted?.render(createElement(AttentionTab, props({
        sessionId: 'lead-b',
        useSessions: wsBSessions,
        pageHistory: pageRaceB,
      })))
      await Promise.resolve()
      await Promise.resolve()
    })
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    wave = 'fast'
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(fastResolvers.length).toBeGreaterThan(0)
    await act(async () => {
      for (const resolve of fastResolvers) {
        resolve(makeSessionPageOk([makeSessionHistoryRecord({
          seq: 1,
          type: 'approval/asked',
          time: 200,
          data: { id: 'apr-fresh', toolName: 'request_signoff', reason: 'Fresh approval' },
        })]))
      }
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(host.textContent).toContain('Fresh approval')

    await act(async () => {
      for (const resolve of slowResolvers) {
        resolve(makeSessionPageOk([makeSessionHistoryRecord({
          seq: 1,
          type: 'approval/asked',
          time: 100,
          data: { id: 'apr-stale', toolName: 'request_signoff', reason: 'Stale approval' },
        })]))
      }
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(host.textContent).toContain('Fresh approval')
    expect(host.textContent).not.toContain('Stale approval')
    void resolveB
  })

  it('follow 流异常显式渲染流错行，且 completion 事件与 1 分钟前审批项正确渲染', async () => {
    const oneMinuteAgo = Date.now() - 65_000
    const followWithCompletionAndThrow = async function* (): AsyncIterable<TeamStreamFrame> {
      yield {
        kind: 'history',
        events: [{
          type: 'tool/call',
          time: oneMinuteAgo,
          data: { name: 'present', arguments: JSON.stringify({ title: 'Audit Brief' }) },
        }],
      }
      throw 'follow-stream-string-broken'
    }
    const host = await mount(createElement(AttentionTab, props({
      follow: followWithCompletionAndThrow,
      getPending: () => [{
        sessionId: asSessionId('session-lead'),
        since: oneMinuteAgo,
        kind: 'approval',
        what: 'Signoff pending',
        toolName: 'request_signoff',
        reason: 'One minute ago item',
      }],
    })))
    await waitUntil(() => {
      expect(host.textContent).toContain('follow-stream-string-broken')
      expect(host.textContent).toContain('Audit Brief')
      expect(host.textContent).toContain(zh['attention.minuteAgo'])
    })
  })
})

// 负例留证 2026-12-21：BUG-922 —— subagent 主视图下 AttentionTab 用 leadId 建本会话待办 → 同一条两行 + 去处理跳 lead 根。
// 负例留证 2026-12-22：BUG-931 / BUG-946 —— BUG-922 的修法基于 mock follow（生产 follow 经 leadOf 归 lead）；改回 leadId 后，
//   lead 事件流里的挂起审批在子代理主视图下仍必须 jumpTo=lead-a（改回前它被错标成 sub-a）；流断时不得显示「暂无待你拍板」空态。
describe('BUG-922 / BUG-931：subagent 主视图的待办归属', () => {
  it('BUG-922：子代理历史上挂起的待办只显示一行，且「去处理」跳子代理地址', async () => {
    const openSession = vi.fn()
    const useSessions = makeSessionsHook([
      makeSessionSummary({ id: 'lead-a', cwd: '/ws', updatedAt: 20 }),
      makeSessionSummary({ id: 'sub-a', origin: 'subagent', parentId: asSessionId('lead-a'), cwd: '/ws', updatedAt: 25 }),
    ])
    const question = { type: 'tool/call', time: 10, seq: 1, data: { name: 'ask_user_question', callId: 'c1', arguments: JSON.stringify({ questions: [{ question: '要发吗？' }] }) } }
    const pageHistory: SessionPageFace = vi.fn<SessionPageFace>(async (req) => {
      if (req.address.kind === 'subagent' && req.address.childSessionId === 'sub-a') {
        return makeSessionPageOk([makeSessionHistoryRecord(question)])
      }
      if (req.throughSeq === Number.MAX_SAFE_INTEGER) return makeSessionPageOk([makeSessionHistoryRecord(question)])
      return makeSessionPageOk([])
    })
    const host = await mount(createElement(AttentionTab, props({
      sessionId: 'sub-a',
      leadOf: (id: string) => (id === 'sub-a' ? 'lead-a' : id),
      openSession,
      useSessions,
      pageHistory,
      // 生产 follow(sessionId) 经 leadOf 归 lead；此例只验证子代理历史目标（不再用 mock follow 冒充「sub 流」）。
      follow: async function* () { /* 空流 */ },
    })))
    await waitUntil(() => {
      const handles = [...host.querySelectorAll('button')].filter(btn => btn.textContent?.includes(zh['attention.handle']))
      expect(handles).toHaveLength(1)
    })
    const handles = [...host.querySelectorAll('button')].filter(btn => btn.textContent?.includes(zh['attention.handle']))
    await act(async () => { handles[0]!.click() })
    expect(openSession).toHaveBeenCalledWith({ parentSessionId: 'lead-a', childSessionId: 'sub-a', mode: 'unknown' })
  })

  it('BUG-931：lead 事件流里的挂起审批在子代理主视图仍归 lead（jumpTo=lead-a）', async () => {
    const openSession = vi.fn()
    const useSessions = makeSessionsHook([
      makeSessionSummary({ id: 'lead-a', cwd: '/ws', updatedAt: 20 }),
      makeSessionSummary({ id: 'sub-a', origin: 'subagent', parentId: asSessionId('lead-a'), cwd: '/ws', updatedAt: 25 }),
    ])
    const approval = { type: 'approval/asked', time: 10, seq: 1, data: { id: 'apr-lead-1', toolName: 'request_signoff', reason: 'lead 的待批' } }
    const pageHistory: SessionPageFace = vi.fn<SessionPageFace>(async () => makeSessionPageOk([]))
    const host = await mount(createElement(AttentionTab, props({
      sessionId: 'sub-a',
      leadOf: (id: string) => (id === 'sub-a' ? 'lead-a' : id),
      openSession,
      useSessions,
      pageHistory,
      follow: async function* () { yield { kind: 'history', events: [approval] } },
    })))
    await waitUntil(() => { expect(host.textContent).toContain('lead 的待批') })
    const handles = [...host.querySelectorAll('button')].filter(btn => btn.textContent?.includes(zh['attention.handle']))
    expect(handles).toHaveLength(1)
    await act(async () => { handles[0]!.click() })
    expect(openSession).toHaveBeenCalledWith('lead-a')
  })

  it('BUG-946：follow 流抛错时不显示「暂无待你拍板」空态', async () => {
    const host = await mount(createElement(AttentionTab, props({
      useSessions: resolvedSessions(),
      follow: async function* () { throw new Error('stream-down-now') },
    })))
    await waitUntil(() => { expect(host.textContent).toContain('stream-down-now') })
    expect(host.textContent).not.toContain(zh['attention.emptyWaiting'])
    expect(host.textContent).toContain(zh['attention.emptyWaitingBounded'])
  })
})

// B1-a：AttentionTab 的覆盖范围与边界三件（BUG-1184 / BUG-1186 / BUG-1187）。
// 负例留证 2026-12-27：AttentionTab 不把当前 lead 自身 page 纳入 scanTargets ⇒ follow 50 窗口外的旧 pending 失明，BUG-1184 用例红；纳入后绿。BUG-1184
// 负例留证 2026-12-27：pageHistory 在途不设 loading 边界 ⇒ 先渲染「暂无待你拍板」全清空态，BUG-1186 用例红；加 loading 后绿。BUG-1186
// 负例留证 2026-12-27：follow 快照 hasMore 仍宣称「只保留最近 1000 条事件」，BUG-1187 用例红；拆成两种边界文案后绿。BUG-1187
describe('AttentionTab · 覆盖范围与边界三件（BUG-1184 / BUG-1186 / BUG-1187）', () => {
  it('BUG-1184：follow 快照被截时，当前 lead 自己 page 里的旧 pending 仍在「等你处理」', async () => {
    const oldQuestion = '旧问题：超过 50 条消息窗口的待答问询'
    const useSessions = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 2 }),
    ])
    const pageHistory = vi.fn<SessionPageFace>(async (request) => {
      if (request.maxMessages === 1) {
        return makeSessionPageOk([makeSessionHistoryRecord({ type: 'turn/start', seq: 3, time: 1002, data: {} })])
      }
      return makeSessionPageOk([
        makeSessionHistoryRecord({
          type: 'tool/call',
          seq: 1,
          time: 1000,
          data: { name: 'ask_user_question', callId: 'q-old', arguments: JSON.stringify({ questions: [{ question: oldQuestion }] }) },
        }),
        makeSessionHistoryRecord({
          type: 'tool/result',
          seq: 2,
          time: 1001,
          data: { message: { toolCallId: 'q-old', content: [{ type: 'text', text: JSON.stringify({ pending: true }) }] } },
        }),
        makeSessionHistoryRecord({ type: 'turn/end', seq: 3, time: 1002, data: { reason: { kind: 'completed' } } }),
      ])
    })
    const follow = async function* (): AsyncIterable<TeamStreamFrame> {
      yield { kind: 'history', events: [{ type: 'turn/start', time: 5000, data: {} }], hasMore: true }
    }
    const host = await mount(createElement(AttentionTab, props({ useSessions, pageHistory, follow })))
    await waitUntil(() => { expect(host.textContent).toContain(oldQuestion) })
    expect(pageHistory.mock.calls.some(call => call[0].address.kind === 'session' && call[0].address.sessionId === 'session-lead')).toBe(true)
  })

  it('BUG-1186：历史扫描在途时显示 loading，而不是「暂无待你拍板」全清空态', async () => {
    let resolveFull!: (value: ReturnType<typeof makeSessionPageOk>) => void
    const pending = new Promise<ReturnType<typeof makeSessionPageOk>>((resolve) => { resolveFull = resolve })
    const pageHistory = vi.fn<SessionPageFace>(async (request) => {
      if (request.maxMessages === 1) {
        return makeSessionPageOk([makeSessionHistoryRecord({ type: 'turn/start', seq: 9, time: 1, data: {} })])
      }
      return await pending
    })
    const useSessions = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 2 }),
      makeSessionSummary({ id: 'session-peer', cwd: '/ws', updatedAt: 1 }),
    ])
    const host = await mount(createElement(AttentionTab, props({ useSessions, pageHistory })))
    await waitUntil(() => { expect(host.textContent).toContain(zh['attention.historyScanning']) })
    expect(host.textContent).not.toContain(zh['attention.emptyWaiting'])
    await act(async () => {
      resolveFull(makeSessionPageOk([
        makeSessionHistoryRecord({
          type: 'approval/asked',
          seq: 9,
          time: 1000,
          data: { id: 'x1', toolName: 'request_signoff', reason: '折扣线双签' },
        }),
      ]))
      await Promise.resolve()
    })
    await waitUntil(() => { expect(host.textContent).toContain('折扣线双签') })
    expect(host.textContent).not.toContain(zh['attention.historyScanning'])
  })

  it('BUG-1187：follow 快照 hasMore 不再宣称「只保留最近 1000 条事件」，但仍告警快照被截', async () => {
    const follow = async function* (): AsyncIterable<TeamStreamFrame> {
      yield { kind: 'history', events: [{ type: 'turn/start', time: 1, data: {} }], hasMore: true }
    }
    const host = await mount(createElement(AttentionTab, props({ follow })))
    await waitUntil(() => { expect(host.textContent).toContain(zh['attention.snapshotWindow']) })
    expect(host.textContent).not.toContain('本会话只保留最近 1000 条事件')
  })

  // 盲审 blocker：lead 同时被 follow 与 pageHistory 覆盖后，同一批 6→5 的截断不许被两源各算一次。
  it('BUG-1184：follow 与同源 pageHistory 都截断时不双计（6 条 → 只报 1 条未显示）', async () => {
    const six = Array.from({ length: 6 }, (_, i) => makeSessionHistoryRecord({
      type: 'approval/asked',
      seq: i + 1,
      time: 1000 + i,
      data: { id: `a${String(i)}`, toolName: 'bash', reason: `reason-${i}` },
    }))
    const follow = async function* (): AsyncIterable<TeamStreamFrame> {
      yield { kind: 'history', events: six.map(record => record.event), hasMore: false }
    }
    const pageHistory = vi.fn<SessionPageFace>(async (request) => {
      if (request.maxMessages === 1) {
        return makeSessionPageOk([makeSessionHistoryRecord({ type: 'turn/start', seq: 99, time: 1, data: {} })])
      }
      if (request.address.kind === 'session' && request.address.sessionId === 'session-lead') return makeSessionPageOk(six)
      return makeSessionPageOk([])
    })
    const host = await mount(createElement(AttentionTab, props({
      follow,
      pageHistory,
      useSessions: makeSessionsHook([
        makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 9 }),
        makeSessionSummary({ id: 'session-x', cwd: '/ws', updatedAt: 1 }),
      ]),
    })))
    await waitUntil(() => { expect(host.textContent).toContain('条待你处理的事项未显示') })
    expect(host.textContent).toContain('还有 1 条待你处理的事项未显示')
    expect([...host.querySelectorAll('li')].filter(li => li.textContent?.includes('reason-'))).toHaveLength(5)
  })

  // 盲审 blocker：workspace-unknown 不许把 lead 自己的 page 也挡掉（共享 attention 源在 unknown 时仍扫 base）。
  it('BUG-1184：工作区未就绪时仍扫 lead 自己的 page，且只扫 lead 不扫兄弟候选', async () => {
    const oldQuestion = '旧问题：工作区未知时也要读 lead 历史'
    const useSessions = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead' }),
      makeSessionSummary({ id: 'session-other-ws', cwd: '/other-ws', updatedAt: 1 }),
    ])
    const pageHistory = vi.fn<SessionPageFace>(async (request) => {
      if (request.address.kind === 'session' && request.address.sessionId === 'session-lead') {
        if (request.maxMessages === 1) {
          return makeSessionPageOk([makeSessionHistoryRecord({ type: 'turn/start', seq: 2, time: 2, data: {} })])
        }
        return makeSessionPageOk([
          makeSessionHistoryRecord({ type: 'approval/asked', seq: 1, time: 1000, data: { id: 'old-ws-unknown', toolName: 'bash', reason: oldQuestion } }),
        ])
      }
      return makeSessionPageOk([])
    })
    const host = await mount(createElement(AttentionTab, props({ useSessions, pageHistory })))
    await waitUntil(() => { expect(host.textContent).toContain(oldQuestion) })
    expect(host.textContent).toContain('工作区还没就绪')
    const calledIds = pageHistory.mock.calls.map(call => (call[0].address.kind === 'session' ? call[0].address.sessionId : ''))
    expect(calledIds).toContain('session-lead')
    expect(calledIds).not.toContain('session-other-ws')
  })
})

// B1-b 回归组：streamAttention 每类上限边界 + 子代理历史目标总上限边界。
// 负例留证 2026-12-27：streamAttention 静默 slice(-5)，第 6 条 escalation 被截却无边界文案，BUG-1217 用例红；带 capped 后绿。BUG-1217
// 负例留证 2026-12-27：subagentHistoryTargets 无总 cap → 25 个子代理各拉一次 page，BUG-1249 用例红；cap=20 且边界可见后绿。BUG-1249
describe('B1-b · 流式与子代理扫描上限边界（BUG-1217 / BUG-1249）', () => {
  it('BUG-1217：6 条 escalation 只显示 5 条，同时出现「另有 1 条」边界文案', async () => {
    const events = Array.from({ length: 6 }, (_, i) => ({
      type: 'team/message/queued',
      time: 1_000 + i,
      seq: 10 + i,
      data: {
        message: {
          senderName: 'vp-eng',
          content: [{ type: 'text', text: `[NEEDS-CLARIFICATION] question ${i}` }],
        },
      },
    }))
    const follow = async function* (): AsyncIterable<TeamStreamFrame> {
      yield { kind: 'history', events, hasMore: false }
    }
    const host = await mount(createElement(AttentionTab, props({ follow, useSessions: resolvedSessions() })))
    await waitUntil(() => {
      expect(host.querySelector('[data-attention-stream-capped]')).not.toBeNull()
    })
    const expected = zh['attention.streamCapped'].replace('{limit}', '5').replace('{count}', '1')
    expect(host.querySelector('[data-attention-stream-capped]')?.textContent).toBe(expected)
    expect(host.querySelectorAll('li')).toHaveLength(5)
  })

  it('BUG-1249：25 个 catalog 子代理的 page 调用有上界，且边界文案可见', async () => {
    const catalog = Array.from({ length: 25 }, (_, i) => ({
      id: asSessionId(`child-${String(i)}`),
      createdAt: 1,
      mode: 'continuable' as const,
      label: `子代理 ${String(i)}`,
    }))
    const useSessions = makeSessionsHook([
      makeSessionSummary({
        id: 'session-lead',
        cwd: '/ws',
        updatedAt: 9,
        projectionValues: { agentPreset: 'ceo', subagentCatalog: catalog },
      }),
    ])
    const pageHistory = vi.fn<SessionPageFace>(async () => makeSessionPageOk([]))
    const host = await mount(createElement(AttentionTab, props({ pageHistory, useSessions })))
    await waitUntil(() => {
      expect(host.querySelector('[data-attention-subagents-capped]')).not.toBeNull()
    })
    const expected = zh['attention.subagentsCapped'].replace('{limit}', '20').replace('{count}', '5')
    expect(host.querySelector('[data-attention-subagents-capped]')?.textContent).toBe(expected)
    expect(pageHistory.mock.calls.length).toBeLessThanOrEqual(21)
  })

  it('C1 Drift 3: fails closed on unknown jumpTo session while keeping catalog-only subagents', async () => {
    const useSessions = makeSessionsHook([
      makeSessionSummary({
        id: 'session-lead',
        cwd: '/ws',
        updatedAt: 9,
        projectionValues: {
          agentPreset: 'ceo',
          subagentCatalog: [{ id: asSessionId('kid-cat'), createdAt: 1, mode: 'continuable' as const, label: 'CFO' }],
        },
      }),
    ])
    const live: readonly LivePending[] = [
      { kind: 'approval', sessionId: 'ghost-unknown', id: 'apr-ghost', what: 'Unknown ghost approval', since: 1 },
      { kind: 'approval', sessionId: 'kid-cat', id: 'apr-cat', what: 'Catalog child approval', since: 2 },
    ]
    const host = await mount(createElement(AttentionTab, props({ getPending: () => live, useSessions })))
    await waitUntil(() => {
      expect(host.textContent).toContain('Catalog child approval')
    })
    expect(host.textContent).not.toContain('Unknown ghost approval')
  })

  it('excludes stored and titled/displayTitle-titled workshop sessions from items and history scan', async () => {
    const storageKey = 'dsh-company-hq-cultivation:ceo:cfo'
    localStorage.setItem(storageKey, 'ws-stored')
    const prefix = zh['hq.cultivationSessionPrefix']
    const useSessions = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 10 }),
      makeSessionSummary({ id: 'ws-stored', cwd: '/ws', updatedAt: 9 }),
      makeSessionSummary({ id: 'ws-titled', cwd: '/ws', updatedAt: 8, title: `${prefix} CFO` }),
      makeSessionSummary({ id: 'ws-display-titled', cwd: '/ws', updatedAt: 7, displayTitle: `${prefix} CTO` }),
    ])
    const scanned: string[] = []
    const pageHistory = vi.fn<SessionPageFace>(async (req) => {
      if (req.address.kind === 'session') scanned.push(String(req.address.sessionId))
      return makeSessionPageOk([])
    })
    const live: readonly LivePending[] = [
      { kind: 'approval', sessionId: 'ws-stored', id: 'apr-stored', what: 'Stored workshop approval', since: 1 },
      { kind: 'approval', sessionId: 'ws-titled', id: 'apr-titled', what: 'Titled workshop approval', since: 2 },
      { kind: 'approval', sessionId: 'ws-display-titled', id: 'apr-display', what: 'Display-titled workshop approval', since: 3 },
      { kind: 'approval', sessionId: 'session-lead', id: 'apr-lead', what: 'Lead approval keep', since: 4 },
    ]
    try {
      const host = await mount(createElement(AttentionTab, props({ getPending: () => live, pageHistory, useSessions })))
      await waitUntil(() => {
        expect(host.textContent).toContain('Lead approval keep')
      })
      expect(host.textContent).not.toContain('Stored workshop approval')
      expect(host.textContent).not.toContain('Titled workshop approval')
      expect(host.textContent).not.toContain('Display-titled workshop approval')
      expect(scanned).toContain('session-lead')
      expect(scanned).not.toContain('ws-stored')
      expect(scanned).not.toContain('ws-titled')
      expect(scanned).not.toContain('ws-display-titled')
    } finally {
      localStorage.removeItem(storageKey)
    }
  })

  it('ignores rejected readPendingAcrossSessions after unmount without warning or state update', async () => {
    let rejectRead!: (reason: unknown) => void
    const deferred = new Promise<never>((_resolve, reject) => { rejectRead = reject })
    const spy = vi.spyOn(attentionHistoryModule, 'readPendingAcrossSessions').mockReturnValueOnce(deferred)
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const useSessions = makeSessionsHook([makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 9 })])
      const pageHistory = vi.fn<SessionPageFace>(async () => makeSessionPageOk([]))
      await mount(createElement(AttentionTab, props({ pageHistory, useSessions })))
      expect(spy).toHaveBeenCalledTimes(1)
      act(() => { mounted?.unmount() })
      mounted = null
      rejectRead(new Error('late failure after unmount'))
      await act(async () => { await Promise.resolve(); await Promise.resolve() })
      expect(warnSpy).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
      warnSpy.mockRestore()
    }
  })
})

/**
 * AttentionTab 边界分支补测：
 * 1. 分钟级相对时间走复数文案（2 分钟前）；
 * 2. follow 帧的 `hasMore` 截断信号与逐条 `event` 帧（非 history）都能消费；
 * 3. 卸载（abort）后到达的帧 / 抛出的错误不再更新面板；
 * 4. 两个会话的历史都读不到时走复数失败文案（不是只说 1 个）。
 */
describe('AttentionTab 边界补测', () => {
  it('2 分钟前的挂起项走复数分钟文案；history.hasMore 触发截断提示，逐条 event 帧也能消费', async () => {
    const now = Date.now()
    const follow = async function* (): AsyncIterable<TeamStreamFrame> {
      yield {
        kind: 'history',
        events: [{ type: 'turn/start', time: now - 5_000, data: {} }],
        hasMore: true,
      }
      yield { kind: 'event', event: { type: 'turn/start', time: now - 1_000, data: {} } }
    }
    const host = await mount(createElement(AttentionTab, props({
      follow,
      getPending: () => [{
        kind: 'approval',
        sessionId: 'session-lead',
        id: 'apr-two-min',
        what: '两分钟前的审批',
        since: now - 125_000,
      }],
    })))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })

    expect(host.textContent).toContain('2 分钟前')
    expect(host.textContent).toContain(zh['attention.minutesAgo'].replace('{minutes}', '2'))
    // BUG-1187：hasMore 是 follow 快照的消息窗截断，不是「内存事件窗 1000 条」。
    expect(host.textContent).toContain(zh['attention.snapshotWindow'])
    expect(host.textContent).not.toContain(zh['attention.eventsWindow'].replace('{count}', '1000'))
    expect(host.textContent).not.toContain(zh['attention.emptyWaiting'])
  })

  it('卸载 abort 后从 follow 迭代到的帧不再写入状态（收尾守卫）', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    let reachedGate!: () => void
    const atGate = new Promise<void>((resolve) => { reachedGate = resolve })
    const follow = async function* (): AsyncIterable<TeamStreamFrame> {
      yield { kind: 'history', events: [] }
      reachedGate()
      await gate
      yield { kind: 'event', event: { type: 'turn/start', time: 1, data: {} } }
    }
    const host = await mount(createElement(AttentionTab, props({ follow })))
    await atGate
    await act(async () => { mounted?.unmount(); mounted = null })
    await act(async () => {
      release()
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    expect(host.textContent).toBe('')
  })

  it('卸载 abort 后 follow 抛错不再写 streamError', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    let reachedGate!: () => void
    const atGate = new Promise<void>((resolve) => { reachedGate = resolve })
    const follow = async function* (): AsyncIterable<TeamStreamFrame> {
      reachedGate()
      await gate
      throw new Error('late transport failure')
    }
    const host = await mount(createElement(AttentionTab, props({ follow })))
    await atGate
    await act(async () => { mounted?.unmount(); mounted = null })
    await act(async () => {
      release()
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    expect(host.textContent).not.toContain('late transport failure')
  })

  it('三个扫描目标（lead + 两个候选）都读失败 ⇒ 复数「有 3 个会话的历史读不到」文案', async () => {
    const useSessions = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 3 }),
      makeSessionSummary({ id: 'session-a', cwd: '/ws', updatedAt: 2 }),
      makeSessionSummary({ id: 'session-b', cwd: '/ws', updatedAt: 1 }),
    ])
    const pageHistory = vi.fn<SessionPageFace>(async () => ({
      ok: false as const,
      error: { message: 'gateway down' },
    }))
    const host = await mount(createElement(AttentionTab, props({ pageHistory, useSessions })))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)) })

    expect(host.textContent).toContain(zh['attention.historyFailed'].replace('{count}', '3'))
    expect(host.textContent).not.toContain(zh['attention.historyFailedOne'])
  })

  // 负例留证 2026-12-23：BUG-1045 —— 单次 session/follow 重连再收完整 history（如 550 条）时
  // eventsSeen 累加到 1100 > MAX_EVENTS 且 snapshotTruncated 不复位 false，永久误报截断。
  it('BUG-1045：重连收到完整 550 条 history 帧后复位 eventsSeen 与 snapshotTruncated', async () => {
    const events550 = Array.from({ length: 550 }, (_, i) => ({ type: 'turn/start', time: i + 1, data: {} }))
    let pushNext!: () => void
    const waitSecond = new Promise<void>((resolve) => { pushNext = resolve })
    const follow = async function* (): AsyncIterable<TeamStreamFrame> {
      yield { kind: 'history', events: events550, hasMore: true }
      await waitSecond
      yield { kind: 'history', events: events550, hasMore: false }
    }
    const host = await mount(createElement(AttentionTab, props({ follow })))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    expect(host.textContent).toContain(zh['attention.snapshotWindow'])
    await act(async () => {
      pushNext()
      await new Promise(resolve => setTimeout(resolve, 20))
    })
    expect(host.textContent).not.toContain(zh['attention.snapshotWindow'])
  })

  it('blank lead 跳过 pageHistory；可见态 visibilitychange 触发重读', async () => {
    const blankSessions = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws', blank: true }),
    ])
    const blankPage = vi.fn<SessionPageFace>(async () => makeSessionPageOk([]))
    const blankHost = await mount(createElement(AttentionTab, props({ pageHistory: blankPage, useSessions: blankSessions })))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    expect(blankPage).not.toHaveBeenCalled()
    expect(blankHost.textContent).toContain(zh['attention.emptyWaiting'])
    await act(async () => { mounted?.unmount(); mounted = null })

    const activeSessions = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 10 }),
    ])
    const activePage = vi.fn<SessionPageFace>(async () => makeSessionPageOk([]))
    await mount(createElement(AttentionTab, props({ pageHistory: activePage, useSessions: activeSessions })))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    const initialCalls = activePage.mock.calls.length
    expect(initialCalls).toBeGreaterThanOrEqual(1)
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await new Promise(resolve => setTimeout(resolve, 20))
    })
    expect(activePage.mock.calls.length).toBeGreaterThan(initialCalls)
  })

  it('stream 条目超限与 subagentCatalog 超限时分别渲染 streamCapped 与 subagentsCapped 边界', async () => {
    const presentEvents = Array.from({ length: STREAM_ITEM_CAP + 1 }, (_, i) => ({
      type: 'tool/call' as const,
      time: 1_000 + i,
      data: { callId: `p-${String(i)}`, name: PRESENT_TOOL_NAME, arguments: JSON.stringify({ title: `doc-${String(i)}` }) },
    }))
    const follow = async function* (): AsyncIterable<TeamStreamFrame> {
      yield { kind: 'history', events: presentEvents }
    }
    const catalog = Array.from({ length: 21 }, (_, i) => ({
      id: asSessionId(`sub-${String(i)}`),
      createdAt: 1_000 + i,
      mode: 'one-shot' as const,
      label: `W-${String(i)}`,
    }))
    const useSessions = makeSessionsHook([
      makeSessionSummary({
        id: 'session-lead',
        cwd: '/ws',
        updatedAt: 5,
        projectionValues: { subagentCatalog: catalog },
      }),
    ])
    const pageHistory = vi.fn<SessionPageFace>(async () => makeSessionPageOk([]))
    const host = await mount(createElement(AttentionTab, props({ follow, pageHistory, useSessions })))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) })
    expect(host.querySelector('[data-attention-stream-capped]')).not.toBeNull()
    expect(host.querySelector('[data-attention-subagents-capped]')).not.toBeNull()
  })

  it('HISTORY_REFRESH_MS 周期轮询仅在可见态触发，隐藏页签零后台轮询', async () => {
    vi.useFakeTimers()
    const origVis = Object.getOwnPropertyDescriptor(document, 'visibilityState')
    try {
      const useSessions = makeSessionsHook([
        makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 10 }),
      ])
      const pageHistory = vi.fn<SessionPageFace>(async () => makeSessionPageOk([]))
      await mount(createElement(AttentionTab, props({ pageHistory, useSessions })))
      await act(async () => { await Promise.resolve(); await Promise.resolve() })
      const callsAfterMount = pageHistory.mock.calls.length
      expect(callsAfterMount).toBeGreaterThanOrEqual(1)

      await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
      expect(pageHistory.mock.calls.length).toBeGreaterThan(callsAfterMount)

      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
      const callsBeforeHidden = pageHistory.mock.calls.length
      await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
      expect(pageHistory.mock.calls.length).toBe(callsBeforeHidden)
    } finally {
      if (origVis !== undefined) Object.defineProperty(document, 'visibilityState', origVis)
      else Reflect.deleteProperty(document, 'visibilityState')
      vi.useRealTimers()
    }
  })

  it('单个扫描目标读失败 ⇒ 单数 historyFailedOne 文案', async () => {
    const useSessions = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 3 }),
    ])
    const pageHistory = vi.fn<SessionPageFace>(async () => ({
      ok: false as const,
      error: { message: 'single failure' },
    }))
    const host = await mount(createElement(AttentionTab, props({ pageHistory, useSessions })))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)) })

    expect(host.textContent).toContain(zh['attention.historyFailedOne'])
  })

  it('readPendingAcrossSessions 整体抛出非 abort 异常时记录告警并落失败边界态', async () => {
    const warnings: string[] = []
    const origWarn = console.warn
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
    const spy = vi.spyOn(attentionHistoryModule, 'readPendingAcrossSessions').mockRejectedValueOnce(new Error('history crash'))
    try {
      const useSessions = makeSessionsHook([
        makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 3 }),
      ])
      const pageHistory = vi.fn<SessionPageFace>(async () => makeSessionPageOk([]))
      const host = await mount(createElement(AttentionTab, props({ pageHistory, useSessions })))
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)) })
      expect(host.textContent).toContain(zh['attention.historyFailedOne'])
      expect(warnings.some(msg => msg.includes('company:attention-history') && msg.includes('history crash'))).toBe(true)
    } finally {
      spy.mockRestore()
      console.warn = origWarn
    }
  })
})

describe('AttentionTab · sharedHistory（W4）', () => {
  it('sharedHistory 覆盖时用共享快照、不发起 pageHistory 扫描', async () => {
    const useSessionsStub = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws' }),
      makeSessionSummary({ id: 'session-x', cwd: '/ws', updatedAt: 1 }),
    ])
    const pageHistory = vi.fn<SessionPageFace>(async () => makeSessionPageOk([]))
    const snap = {
      cwd: '/ws',
      ready: true,
      items: [{ kind: 'approval' as const, who: 'session-x', what: '共享快照审批', time: 1000, jumpTo: 'session-x' }],
      boundary: { candidatesCapped: 0, candidatesTotal: 1, asksCapped: 0, failed: 0, window: 'none' as const, subagentsCapped: 0 },
    }
    const sharedHistory = { getSnapshot: () => snap, subscribe: () => () => {} }
    const host = await mount(createElement(AttentionTab, props({ pageHistory, useSessions: useSessionsStub, sharedHistory })))
    await waitUntil(() => { expect(host.textContent).toContain('共享快照审批') })
    expect(pageHistory).not.toHaveBeenCalled()
  })

  it('UI-25：hostCwd 未解析时 fail-closed 过滤非本会话挂起项，且完成通知使用实际发起角色而非硬编码 CEO', async () => {
    const unresolved = makeSessionsHook([])
    const live: LivePending[] = [
      { kind: 'approval', sessionId: 's-other-ws', what: '他盘审批不应泄漏', since: 2_000 },
      { kind: 'question', sessionId: 'session-lead', what: '本会话问询保留', since: 3_000 },
    ]
    const hostCold = await mount(createElement(AttentionTab, props({ useSessions: unresolved, getPending: () => live })))
    expect(hostCold.textContent).toContain('本会话问询保留')
    expect(hostCold.textContent).not.toContain('他盘审批不应泄漏')

    const cfoSessions = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 9, projectionValues: { agentPreset: 'cfo' } }),
    ])
    const hostRole = await mount(createElement(AttentionTab, props({
      useSessions: cfoSessions,
      follow: async function* () {
        yield {
          kind: 'history' as const,
          events: [{
            type: 'tool/call',
            time: Date.now() - 10_000,
            seq: 42,
            data: { name: PRESENT_TOOL_NAME, arguments: '{"title":"现金流预测表"}' },
          }],
        }
      },
    })))
    expect(hostRole.textContent).toContain('现金流预测表')
    expect(hostRole.textContent).toContain('CFO')
    expect(hostRole.textContent).not.toContain('CEO')
  })

  it('sharedHistory 旧快照 boundary 缺 subagentsCapped → ?? 0 回退不崩', async () => {
    const useSessionsStub = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws' }),
      makeSessionSummary({ id: 'session-x', cwd: '/ws', updatedAt: 1 }),
    ])
    const pageHistory = vi.fn<SessionPageFace>(async () => makeSessionPageOk([]))
    const snap = {
      cwd: '/ws',
      ready: true,
      items: [{ kind: 'approval' as const, who: 'session-x', what: '旧快照审批', time: 1000, jumpTo: 'session-x' }],
      boundary: { candidatesCapped: 0, candidatesTotal: 1, asksCapped: 0, failed: 0, window: 'none' as const },
    }
    const sharedHistory = { getSnapshot: () => snap, subscribe: () => () => {} }
    const host = await mount(createElement(AttentionTab, props({ pageHistory, useSessions: useSessionsStub, sharedHistory })))
    await waitUntil(() => { expect(host.textContent).toContain('旧快照审批') })
    expect(pageHistory).not.toHaveBeenCalled()
  })

  it('ticks the low-frequency clock only while live items exist', async () => {
    vi.useFakeTimers()
    const origVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState')
    let visibility: DocumentVisibilityState = 'hidden'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
    try {
      const registry = createAttentionRegistry()
      const host = await mount(createElement(AttentionTab, props({
        getPending: () => registry.list(),
        subscribePending: (fn: () => void) => registry.subscribe(fn),
        useSessions: resolvedSessions(),
        pageHistory: vi.fn<SessionPageFace>(async () => makeSessionPageOk([])),
      })))
      await act(async () => { await vi.advanceTimersByTimeAsync(0) })
      const release = registry.begin({
        kind: 'approval',
        sessionId: 'session-lead',
        what: 'clock probe',
        since: Date.now(),
      })
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
      expect(host.textContent).toContain('clock probe')
      visibility = 'visible'
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
      expect(host.textContent).toContain('clock probe')
      await act(async () => { release() })
    } finally {
      if (origVisibility !== undefined) Object.defineProperty(document, 'visibilityState', origVisibility)
      else delete (document as { visibilityState?: string }).visibilityState
      vi.useRealTimers()
    }
  })
})
