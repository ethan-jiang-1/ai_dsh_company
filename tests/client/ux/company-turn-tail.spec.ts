// @vitest-environment happy-dom
// 负例留证 2026-11-27：registerWaveS4Ux 的 openOps/openArchive 去掉 openOnSessionSurface 包装直接调 openTab ⇒ HQ/无会话表面态触发抛 sidebarRight: no
// session surface is mounted（BUG-399）；还原后绿。BUG-399
/** Wave S4 `companyTurnSummaryDefinition` 与 `CompanyTurnTailCard`（`conversation.chat.turnTail`）单测。 */
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { en, zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import {
  COMPANY_TURN_SUMMARY_KIND,
  CompanyTurnTailCard,
  companyTurnSummaryDefinition,
  hasNativeTurnDeliverables,
  isCompanyTurnTool,
  selectCompanyTurnSummary,
} from '../../../packages/company-pack/src/client/ux/company-turn-tail.tsx'
import { registerWaveS4Ux } from '../../../packages/company-pack/src/client/ux/register-s4-ux.ts'
import { createHubSubViewStore } from '../../../packages/company-pack/src/client/contract/hub-subview-store.ts'
import companyTurnTailCss from '../../../packages/company-pack/src/client/ux/company-turn-tail.module.css'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'
import { asSessionId, v4ToolCallEvent, v4ToolResultEvent } from '../../support/dsh-contract-fixtures.ts'

type MatchInput = Parameters<typeof companyTurnSummaryDefinition.match>[0]
type StartCtx = Parameters<typeof companyTurnSummaryDefinition.start>[0]
type StartInput = Parameters<typeof companyTurnSummaryDefinition.start>[1]
type StartMeta = Parameters<typeof companyTurnSummaryDefinition.start>[2]
type UpdateStateWrap = Parameters<typeof companyTurnSummaryDefinition.update>[0]
type UpdateInput = Parameters<typeof companyTurnSummaryDefinition.update>[1]
type TurnSummaryState = ReturnType<typeof companyTurnSummaryDefinition.start>
type TurnProp = ComponentProps<typeof CompanyTurnTailCard>['turn']
type CardProps = ComponentProps<typeof CompanyTurnTailCard>

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = (dict: Record<CompanyKey, string>): CompanyT =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const raw = dict[key]
    return params === undefined
      ? raw
      : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
  }) as CompanyT

function matchEvt(event: object) {
  return companyTurnSummaryDefinition.match(event as MatchInput)
}

function startTurn(event: object): TurnSummaryState {
  return companyTurnSummaryDefinition.start({} as StartCtx, { event } as StartInput, {} as StartMeta)
}

function updateTurn(state: TurnSummaryState, event: object): TurnSummaryState {
  return companyTurnSummaryDefinition.update({ state } as UpdateStateWrap, { event } as UpdateInput)
}

function buildLoc(state: TurnSummaryState, location: 'turn' | 'message', prev: unknown) {
  return companyTurnSummaryDefinition.buildLocationData?.(
    { state } as UpdateStateWrap,
    location as Parameters<NonNullable<typeof companyTurnSummaryDefinition.buildLocationData>>[1],
    prev as Parameters<NonNullable<typeof companyTurnSummaryDefinition.buildLocationData>>[2],
  )
}

function makeTurnProp(entries: ReadonlyArray<readonly [string, unknown]> = []): TurnProp {
  return { data: new Map(entries) } as unknown as TurnProp
}

function makeCardProps(overrides: {
  readonly turn: TurnProp
  readonly openOps: () => void
  readonly openArchive: () => void
  readonly t: CompanyT
  readonly sessionId?: string
  readonly useSessions?: unknown
}): CardProps {
  return {
    ...overrides,
    ...(overrides.sessionId === undefined ? {} : { sessionId: asSessionId(overrides.sessionId) }),
  } as unknown as CardProps
}

describe('Wave S4 companyTurnSummaryDefinition & CompanyTurnTailCard', () => {
  it('recognizes company tools and accumulates turn summary without touching uiConversation.groups', () => {
    expect(isCompanyTurnTool('request_signoff')).toBe(true)
    expect(isCompanyTurnTool('present')).toBe(true)
    expect(isCompanyTurnTool('company_report')).toBe(true)
    expect(isCompanyTurnTool('vp_eng')).toBe(true)
    expect(isCompanyTurnTool('spawn_teammate')).toBe(true)
    expect(isCompanyTurnTool('bash')).toBe(false)
    // W2：纯轮询查询工具不触发里程碑卡，保持对话流安静
    expect(isCompanyTurnTool('wait_agent')).toBe(false)
    expect(isCompanyTurnTool('list_agents')).toBe(false)
    expect(isCompanyTurnTool('team_task_list')).toBe(false)
    expect(isCompanyTurnTool('team_task_get')).toBe(false)

    const startEvt = { type: 'turn/start', seq: 1, time: 100, data: { turn: 3 } }
    const callEvt = v4ToolCallEvent({ seq: 2, time: 101, turn: 3, callId: 'c1', name: 'request_signoff' })
    const delegEvt = v4ToolCallEvent({ seq: 3, time: 102, turn: 3, callId: 'c2', name: 'vp_eng' })
    const teamEvt = v4ToolCallEvent({ seq: 31, time: 102, turn: 3, callId: 'c2b', name: 'spawn_teammate' })
    const presentEvt = v4ToolCallEvent({ seq: 32, time: 102, turn: 3, callId: 'c2c', name: 'present' })
    const bashEvt = v4ToolCallEvent({ seq: 4, time: 103, turn: 3, callId: 'c3', name: 'bash' })

    expect(matchEvt(startEvt)).toEqual({ id: '3', role: 'start' })
    expect(matchEvt(callEvt)).toEqual({ id: '3', role: 'update' })
    expect(matchEvt(bashEvt)).toBeNull()
    expect(matchEvt(v4ToolResultEvent({ seq: 9, time: 109, turn: 3, toolCallId: 'c1' }))).toEqual({ id: '3', role: 'update' })
    expect(matchEvt({ type: 'tool/result', surfaceOp: { op: 'replace', startSeq: 1, endSeq: 2 }, seq: 9, time: 109, data: { turn: 3 } })).toBeNull()
    expect(matchEvt({ type: 'assistant/text', seq: 10, time: 110, data: {} })).toBeNull()
    expect(() => startTurn(callEvt)).toThrow()

    let state = startTurn(startEvt)
    expect(buildLoc(state, 'turn', null)).toBeNull()
    expect(buildLoc(state, 'message', null)).toBeNull()
    state = updateTurn(state, bashEvt)
    state = updateTurn(state, callEvt)
    state = updateTurn(state, delegEvt)
    state = updateTurn(state, teamEvt)
    state = updateTurn(state, presentEvt)
    state = updateTurn(state, { type: 'assistant/text', seq: 4, time: 103, data: {} })
    state = updateTurn(state, v4ToolResultEvent({ seq: 5, time: 104, turn: 3, toolCallId: 'c1' }))
    state = updateTurn(state, v4ToolResultEvent({ seq: 51, time: 104, turn: 3, toolCallId: 'c1' }))
    state = updateTurn(state, v4ToolResultEvent({ seq: 52, time: 104, turn: 3, toolCallId: 'unknown-call' }))
    state = updateTurn(state, v4ToolResultEvent({ seq: 6, time: 105, turn: 3, toolCallId: 'c2' }))
    state = updateTurn(state, v4ToolResultEvent({ seq: 7, time: 106, turn: 3, toolCallId: 'c2b' }))
    state = updateTurn(state, v4ToolResultEvent({ seq: 8, time: 107, turn: 3, toolCallId: 'c2c' }))

    const loc = buildLoc(state, 'turn', null)
    expect(loc).toEqual({
      kind: 'turn',
      turn: 3,
      key: COMPANY_TURN_SUMMARY_KIND,
      value: {
        turn: 3,
        completedTools: ['request_signoff', 'vp_eng', 'spawn_teammate', 'present'],
        hasSignoff: true,
        hasDelegation: true,
        hasDeliverable: true,
      },
    })
    expect(buildLoc(state, 'turn', loc ?? null)).toBe(loc)
  })

  it('renders null for plain non-company turns and renders tags + navigation for company turns (zh/en clean)', async () => {
    const emptyTurn = makeTurnProp()
    expect(selectCompanyTurnSummary(emptyTurn)).toBeNull()

    const companyTurn = makeTurnProp([
      [COMPANY_TURN_SUMMARY_KIND, {
        turn: 2,
        completedTools: ['request_signoff', 'vp_eng', 'present'],
        hasSignoff: true,
        hasDelegation: true,
        hasDeliverable: true,
      }],
    ])

    const openOps = vi.fn()
    const openArchive = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(createElement(CompanyTurnTailCard, makeCardProps({
        turn: emptyTurn,
        openOps,
        openArchive,
        t: makeT(zh),
      })))
    })
    expect(host.querySelector('[data-company-turn-tail]')).toBeNull()

    await act(async () => {
      root.render(createElement(CompanyTurnTailCard, makeCardProps({
        turn: companyTurn,
        openOps,
        openArchive,
        t: makeT(zh),
      })))
    })
    expect(host.querySelector('[data-company-turn-tail]')).not.toBeNull()
    expect(host.textContent).toContain('3')
    expect(host.textContent).toContain(zh['turnTail.signoff'])
    expect(host.textContent).toContain(zh['turnTail.delegation'])
    expect(host.textContent).toContain(zh['turnTail.deliverable'])

    const opsBtn = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === zh['turnTail.openOps'])!
    const archBtn = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === zh['turnTail.openArchive'])!
    await act(async () => { opsBtn.click(); archBtn.click() })
    expect(openOps).toHaveBeenCalledOnce()
    expect(openArchive).toHaveBeenCalledOnce()

    // Deliverable-only and delegation-only milestone tones
    for (const [label, flags] of [
      ['deliverable', { hasSignoff: false, hasDelegation: false, hasDeliverable: true }],
      ['delegation', { hasSignoff: false, hasDelegation: true, hasDeliverable: false }],
    ] as const) {
      const toneTurn = makeTurnProp([[COMPANY_TURN_SUMMARY_KIND, { turn: 4, completedTools: ['vp_eng'], ...flags }]])
      await act(async () => {
        root.render(createElement(CompanyTurnTailCard, makeCardProps({ turn: toneTurn, openOps, openArchive, t: makeT(zh) })))
      })
      expect(host.querySelector(`[data-milestone-tone="${label}"]`)).not.toBeNull()
    }

    // English copy clean of CJK
    await act(async () => {
      root.render(createElement(CompanyTurnTailCard, makeCardProps({
        turn: companyTurn,
        openOps,
        openArchive,
        t: makeT(en),
      })))
    })
    expect(host.textContent).toContain('Progress: 3 team actions completed')
    expect(host.textContent).not.toMatch(/[\u3400-\u9fff]/u)

    act(() => { root.unmount() })
    host.remove()
  })

  it('BUG-399：registerWaveS4Ux 在 HQ/无会话表面态通过 openOnSessionSurface 切回主会话后打开右栏页签，且 HMR dispose 零残留', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const openTab = vi.fn((id: string) => {
        if (sidebar.mounted.getSnapshot() === undefined) {
          throw new Error(`sidebarRight: no session surface is mounted (${id})`)
        }
      })
      const sidebar = harness.provideSidebarRight({ initialMounted: undefined, onOpenTab: openTab })
      const selectPanel = vi.fn(() => {
        sidebar.setMounted(asSessionId('s-restored'))
      })
      harness.provideLayout(selectPanel)

      let activeEventDefs = 0
      const registerEvent = vi.fn(() => {
        activeEventDefs += 1
        return () => { activeEventDefs -= 1 }
      })
      harness.ctx.provide('uiConversation', { events: { register: registerEvent } } as never)
      await harness.runtime.declare({ 'conversation.chat.turnTail': { kind: 'list', scope: 'session' } } as never)

      const hubStore = createHubSubViewStore()
      const handle = await harness.mountPlugin((ctx) => {
        registerWaveS4Ux(ctx, { hubStore })
      })

      expect(activeEventDefs).toBe(1)
      const entries = harness.slots.entries('conversation.chat.turnTail')
      expect(entries).toHaveLength(1)
      const injected = entries[0]?.inject?.() as { openOps?: () => void; openArchive?: () => void } | undefined

      expect(() => injected?.openOps?.()).not.toThrow()
      expect(selectPanel).toHaveBeenCalledWith(null)
      expect(openTab).toHaveBeenCalledWith('company-ops')
      expect(hubStore.store.getSnapshot().ops).toBe('board')

      sidebar.setMounted(undefined)
      expect(() => injected?.openArchive?.()).not.toThrow()
      expect(openTab).toHaveBeenLastCalledWith('company-archive')
      expect(hubStore.store.getSnapshot().archive).toBe('deliverables')

      await handle.dispose()
      expect(activeEventDefs).toBe(0)
      expect(harness.slots.entries('conversation.chat.turnTail')).toHaveLength(0)
    } finally {
      await harness.dispose()
    }
  })

  // 负例留证 2026-11-28：TurnTail 误读 event.surface、计入 isError 失败、按 toolName 压扁并行数且普通会话调 present 误弹（BUG-417）；全修即绿。BUG-417
  it('BUG-417：跳过 isError=true、按 callId 累计并行次数、并对非公司会话隐藏', async () => {
    let state = startTurn({ type: 'turn/start', seq: 1, time: 1, data: { turn: 1 } })

    const tools: Array<{ id: string; name: string; err: boolean }> = [
      { id: 'c1', name: 'spawn_teammate', err: false },
      { id: 'c2', name: 'spawn_teammate', err: false },
      { id: 'c3', name: 'spawn_teammate', err: false },
      { id: 'c4', name: 'spawn_teammate', err: false },
      { id: 'c-fail', name: 'request_signoff', err: true },
    ]
    for (const item of tools) {
      state = updateTurn(state, v4ToolCallEvent({ seq: 2, time: 2, turn: 1, callId: item.id, name: item.name }))
      state = updateTurn(state, v4ToolResultEvent({ seq: 3, time: 3, turn: 1, toolCallId: item.id, isError: item.err }))
    }

    const loc = buildLoc(state, 'turn', null)
    expect(loc).toMatchObject({
      key: COMPANY_TURN_SUMMARY_KIND,
      value: {
        hasSignoff: false,
        hasDelegation: true,
      },
    })
    expect((loc as { readonly value: { readonly completedTools: readonly string[] } }).value.completedTools).toHaveLength(4)

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const plainSessions = <S>(sel: (s: { projectionsBySession: Record<string, { values: Record<string, unknown> }> }) => S): S =>
      sel({ projectionsBySession: { 's-plain': { values: {} } } })
    const presentTurn = makeTurnProp([[COMPANY_TURN_SUMMARY_KIND, { turn: 1, completedTools: ['present'], hasSignoff: false, hasDelegation: false, hasDeliverable: true }]])

    await act(async () => {
      root.render(createElement(CompanyTurnTailCard, makeCardProps({
        sessionId: 's-plain',
        useSessions: plainSessions,
        turn: presentTurn,
        openOps: vi.fn(),
        openArchive: vi.fn(),
        t: makeT(zh),
      })))
    })
    expect(host.querySelector('[data-company-turn-tail]')).toBeNull()

    // V6.5 Slice 3：含 present（ui-deliverables 交付卡）的公司回合收敛为单行紧凑胶囊（无 40px 图标瓦片），
    // 无 present 的纯委派回合保留标准里程碑卡，消除两张大卡垂直打架。
    const ceoSessions = <S>(sel: (s: { projectionsBySession: Record<string, { values: Record<string, unknown> }> }) => S): S =>
      sel({ projectionsBySession: { 's-ceo': { values: { agentPreset: 'ceo' } } } })
    await act(async () => {
      root.render(createElement(CompanyTurnTailCard, makeCardProps({
        sessionId: 's-ceo',
        useSessions: ceoSessions,
        turn: presentTurn,
        openOps: vi.fn(),
        openArchive: vi.fn(),
        t: makeT(zh),
      })))
    })
    expect(host.querySelector('[data-turn-tail-compact="true"]')).not.toBeNull()
    expect(host.querySelector(`.${companyTurnTailCss['wk-turn-tail-tile']}`)).toBeNull()

    const delegationOnlyTurn = makeTurnProp([[COMPANY_TURN_SUMMARY_KIND, { turn: 2, completedTools: ['vp_eng'], hasSignoff: false, hasDelegation: true, hasDeliverable: false }]])
    await act(async () => {
      root.render(createElement(CompanyTurnTailCard, makeCardProps({
        sessionId: 's-ceo',
        useSessions: ceoSessions,
        turn: delegationOnlyTurn,
        openOps: vi.fn(),
        openArchive: vi.fn(),
        t: makeT(zh),
      })))
    })
    expect(host.querySelector('[data-turn-tail-compact="false"]')).not.toBeNull()
    expect(host.querySelector(`.${companyTurnTailCss['wk-turn-tail-tile']}`)).not.toBeNull()

    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-07：BUG-599 —— CompanyTurnTailCard 未读 turn.data.get('deliverables') 时，原生 presented/changes 回合渲染非紧凑大卡红；接回后绿。
  it('BUG-599：根回合无直接 present 调用但 turn.data.get("deliverables") 含 presented 或 changes 时切换单行紧凑去重态', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const ceoSessions = <S>(sel: (s: { projectionsBySession: Record<string, { values: Record<string, unknown> }> }) => S): S =>
      sel({ projectionsBySession: { 's-ceo': { values: { agentPreset: 'ceo' } } } })

    const nativePresentedTurn = makeTurnProp([
      [COMPANY_TURN_SUMMARY_KIND, { turn: 3, completedTools: ['vp_eng'], hasSignoff: false, hasDelegation: true, hasDeliverable: false }],
      ['deliverables', { presented: [{ path: '.dsh-company/deliverables/mrd/final.md' }] }],
    ])
    await act(async () => {
      root.render(createElement(CompanyTurnTailCard, makeCardProps({
        sessionId: 's-ceo',
        useSessions: ceoSessions,
        turn: nativePresentedTurn,
        openOps: vi.fn(),
        openArchive: vi.fn(),
        t: makeT(zh),
      })))
    })
    expect(host.querySelector('[data-turn-tail-compact="true"]')).not.toBeNull()
    expect(host.querySelector(`.${companyTurnTailCss['wk-turn-tail-tile']}`)).toBeNull()

    const nativeChangesTurn = makeTurnProp([
      [COMPANY_TURN_SUMMARY_KIND, { turn: 4, completedTools: ['vp_eng'], hasSignoff: false, hasDelegation: true, hasDeliverable: false }],
      ['deliverables', { presented: [], changes: { seq: 42 } }],
    ])
    await act(async () => {
      root.render(createElement(CompanyTurnTailCard, makeCardProps({
        sessionId: 's-ceo',
        useSessions: ceoSessions,
        turn: nativeChangesTurn,
        openOps: vi.fn(),
        openArchive: vi.fn(),
        t: makeT(zh),
      })))
    })
    expect(host.querySelector('[data-turn-tail-compact="true"]')).not.toBeNull()
    expect(host.querySelector(`.${companyTurnTailCss['wk-turn-tail-tile']}`)).toBeNull()

    // changes: null 或无 seq 的空对象不得误判为已渲染原生变更卡片
    const nullChangesTurn = makeTurnProp([
      [COMPANY_TURN_SUMMARY_KIND, { turn: 5, completedTools: ['vp_eng'], hasSignoff: false, hasDelegation: true, hasDeliverable: false }],
      ['deliverables', { presented: [], changes: null }],
    ])
    await act(async () => {
      root.render(createElement(CompanyTurnTailCard, makeCardProps({
        sessionId: 's-ceo',
        useSessions: ceoSessions,
        turn: nullChangesTurn,
        openOps: vi.fn(),
        openArchive: vi.fn(),
        t: makeT(zh),
      })))
    })
    expect(host.querySelector('[data-turn-tail-compact="false"]')).not.toBeNull()
    expect(host.querySelector(`.${companyTurnTailCss['wk-turn-tail-tile']}`)).not.toBeNull()
    expect(Reflect.apply(hasNativeTurnDeliverables, undefined, [{ data: {} }])).toBe(false)

    act(() => { root.unmount() })
    host.remove()
  })
})
