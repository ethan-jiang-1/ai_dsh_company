// @vitest-environment happy-dom
// 负例留证 2026-11-27：registerWaveS4Ux 的 openOps/openArchive 去掉 openOnSessionSurface 包装直接调 openTab ⇒ HQ/无会话表面态触发抛 sidebarRight: no session surface is mounted（BUG-399）；还原后绿。BUG-399
/** Wave S4 `companyTurnSummaryDefinition` 与 `CompanyTurnTailCard`（`conversation.chat.turnTail`）单测。 */
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { en, zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import {
  COMPANY_TURN_SUMMARY_KIND,
  CompanyTurnTailCard,
  companyTurnSummaryDefinition,
  isCompanyTurnTool,
  selectCompanyTurnSummary,
} from '../../../packages/company-pack/src/client/ux/company-turn-tail.tsx'
import { registerWaveS4Ux } from '../../../packages/company-pack/src/client/ux/register-s4-ux.ts'
import { createHubSubViewStore } from '../../../packages/company-pack/src/client/tabs/hub-subview-store.ts'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'

type StartInput = Parameters<typeof companyTurnSummaryDefinition.start>[1]
type UpdateInput = Parameters<typeof companyTurnSummaryDefinition.update>[1]
type TurnProp = ComponentProps<typeof CompanyTurnTailCard>['turn']

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = (dict: Record<CompanyKey, string>) =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const raw = dict[key]
    return params === undefined
      ? raw
      : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
  }) as unknown as CompanyT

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
    const callEvt = { type: 'tool/call', seq: 2, time: 101, data: { turn: 3, callId: 'c1', name: 'request_signoff', arguments: '{}' } }
    const delegEvt = { type: 'tool/call', seq: 3, time: 102, data: { turn: 3, callId: 'c2', name: 'vp_eng', arguments: '{}' } }
    const teamEvt = { type: 'tool/call', seq: 31, time: 102, data: { turn: 3, callId: 'c2b', name: 'spawn_teammate', arguments: '{}' } }
    const presentEvt = { type: 'tool/call', seq: 32, time: 102, data: { turn: 3, callId: 'c2c', name: 'present', arguments: '{}' } }
    const bashEvt = { type: 'tool/call', seq: 4, time: 103, data: { turn: 3, callId: 'c3', name: 'bash', arguments: '{}' } }

    expect(companyTurnSummaryDefinition.match(startEvt as never)).toEqual({ id: '3', role: 'start' })
    expect(companyTurnSummaryDefinition.match(callEvt as never)).toEqual({ id: '3', role: 'update' })
    expect(companyTurnSummaryDefinition.match(bashEvt as never)).toBeNull()
    expect(companyTurnSummaryDefinition.match({ type: 'tool/result', seq: 9, time: 109, data: { turn: 3 } } as never)).toEqual({ id: '3', role: 'update' })
    expect(companyTurnSummaryDefinition.match({ type: 'tool/result', surfaceOp: { op: 'replace', startSeq: 1, endSeq: 2 }, seq: 9, time: 109, data: { turn: 3 } } as never)).toBeNull()
    expect(companyTurnSummaryDefinition.match({ type: 'assistant/text', seq: 10, time: 110, data: {} } as never)).toBeNull()
    expect(() => companyTurnSummaryDefinition.start({} as never, { event: callEvt } as unknown as StartInput, {} as never)).toThrow()

    let state = companyTurnSummaryDefinition.start({} as never, { event: startEvt } as unknown as StartInput, {} as never)
    expect(companyTurnSummaryDefinition.buildLocationData?.({ state } as never, 'turn', null)).toBeNull()
    expect(companyTurnSummaryDefinition.buildLocationData?.({ state } as never, 'message' as never, null)).toBeNull()
    state = companyTurnSummaryDefinition.update({ state } as never, { event: bashEvt } as unknown as UpdateInput)
    state = companyTurnSummaryDefinition.update({ state } as never, { event: callEvt } as unknown as UpdateInput)
    state = companyTurnSummaryDefinition.update({ state } as never, { event: delegEvt } as unknown as UpdateInput)
    state = companyTurnSummaryDefinition.update({ state } as never, { event: teamEvt } as unknown as UpdateInput)
    state = companyTurnSummaryDefinition.update({ state } as never, { event: presentEvt } as unknown as UpdateInput)
    state = companyTurnSummaryDefinition.update({ state } as never, { event: { type: 'assistant/text', seq: 4, time: 103, data: {} } } as unknown as UpdateInput)
    state = companyTurnSummaryDefinition.update({ state } as never, {
      event: { type: 'tool/result', seq: 5, time: 104, data: { turn: 3, message: { source: { callId: 'c1' } } } },
    } as unknown as UpdateInput)
    state = companyTurnSummaryDefinition.update({ state } as never, {
      event: { type: 'tool/result', seq: 51, time: 104, data: { turn: 3, message: { source: { callId: 'c1' } } } },
    } as unknown as UpdateInput)
    state = companyTurnSummaryDefinition.update({ state } as never, {
      event: { type: 'tool/result', seq: 52, time: 104, data: { turn: 3, message: { source: { callId: 'unknown-call' } } } },
    } as unknown as UpdateInput)
    state = companyTurnSummaryDefinition.update({ state } as never, {
      event: { type: 'tool/result', seq: 6, time: 105, data: { turn: 3, message: { source: { callId: 'c2' } } } },
    } as unknown as UpdateInput)
    state = companyTurnSummaryDefinition.update({ state } as never, {
      event: { type: 'tool/result', seq: 7, time: 106, data: { turn: 3, message: { source: { callId: 'c2b' } } } },
    } as unknown as UpdateInput)
    state = companyTurnSummaryDefinition.update({ state } as never, {
      event: { type: 'tool/result', seq: 8, time: 107, data: { turn: 3, message: { source: { callId: 'c2c' } } } },
    } as unknown as UpdateInput)

    const loc = companyTurnSummaryDefinition.buildLocationData?.({ state } as never, 'turn', null)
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
    expect(companyTurnSummaryDefinition.buildLocationData?.({ state } as never, 'turn', loc ?? null)).toBe(loc)
  })

  it('renders null for plain non-company turns and renders tags + navigation for company turns (zh/en clean)', async () => {
    const emptyTurn = { data: new Map() } as unknown as TurnProp
    expect(selectCompanyTurnSummary(emptyTurn)).toBeNull()

    const companyTurn = {
      data: new Map([
        [COMPANY_TURN_SUMMARY_KIND, {
          turn: 2,
          completedTools: ['request_signoff', 'vp_eng', 'present'],
          hasSignoff: true,
          hasDelegation: true,
          hasDeliverable: true,
        }],
      ]),
    } as unknown as TurnProp

    const openOps = vi.fn()
    const openArchive = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(createElement(CompanyTurnTailCard, {
        turn: emptyTurn,
        openOps,
        openArchive,
        t: makeT(zh),
      } as unknown as ComponentProps<typeof CompanyTurnTailCard>))
    })
    expect(host.querySelector('[data-company-turn-tail]')).toBeNull()

    await act(async () => {
      root.render(createElement(CompanyTurnTailCard, {
        turn: companyTurn,
        openOps,
        openArchive,
        t: makeT(zh),
      } as unknown as ComponentProps<typeof CompanyTurnTailCard>))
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
      const toneTurn = {
        data: new Map([[COMPANY_TURN_SUMMARY_KIND, { turn: 4, completedTools: ['vp_eng'], ...flags }]]),
      } as unknown as TurnProp
      await act(async () => {
        root.render(createElement(CompanyTurnTailCard, { turn: toneTurn, openOps, openArchive, t: makeT(zh) } as unknown as ComponentProps<typeof CompanyTurnTailCard>))
      })
      expect(host.querySelector(`[data-milestone-tone="${label}"]`)).not.toBeNull()
    }

    // English copy clean of CJK
    await act(async () => {
      root.render(createElement(CompanyTurnTailCard, {
        turn: companyTurn,
        openOps,
        openArchive,
        t: makeT(en),
      } as unknown as ComponentProps<typeof CompanyTurnTailCard>))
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
        sidebar.setMounted('s-restored' as never)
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
    let state = companyTurnSummaryDefinition.start({} as never, {
      event: { type: 'turn/start', seq: 1, time: 1, data: { turn: 1 } },
    } as unknown as StartInput, {} as never)

    const tools: Array<{ id: string; name: string; err: boolean }> = [
      { id: 'c1', name: 'spawn_teammate', err: false },
      { id: 'c2', name: 'spawn_teammate', err: false },
      { id: 'c3', name: 'spawn_teammate', err: false },
      { id: 'c4', name: 'spawn_teammate', err: false },
      { id: 'c-fail', name: 'request_signoff', err: true },
    ]
    for (const item of tools) {
      state = companyTurnSummaryDefinition.update({ state } as never, {
        event: { type: 'tool/call', seq: 2, time: 2, data: { turn: 1, callId: item.id, name: item.name, arguments: '{}' } },
      } as unknown as UpdateInput)
      state = companyTurnSummaryDefinition.update({ state } as never, {
        event: { type: 'tool/result', seq: 3, time: 3, data: { turn: 1, message: { isError: item.err, source: { callId: item.id } } } },
      } as unknown as UpdateInput)
    }

    const loc = companyTurnSummaryDefinition.buildLocationData?.({ state } as never, 'turn', null)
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
    const plainSessions = <S,>(sel: (s: { projectionsBySession: Record<string, { values: Record<string, unknown> }> }) => S): S =>
      sel({ projectionsBySession: { 's-plain': { values: {} } } })
    const presentTurn = {
      data: new Map([[COMPANY_TURN_SUMMARY_KIND, { turn: 1, completedTools: ['present'], hasSignoff: false, hasDelegation: false, hasDeliverable: true }]]),
    } as unknown as TurnProp

    await act(async () => {
      root.render(createElement(CompanyTurnTailCard, {
        sessionId: 's-plain' as never,
        useSessions: plainSessions as never,
        turn: presentTurn,
        openOps: vi.fn(),
        openArchive: vi.fn(),
        t: makeT(zh),
      } as unknown as ComponentProps<typeof CompanyTurnTailCard>))
    })
    expect(host.querySelector('[data-company-turn-tail]')).toBeNull()

    act(() => { root.unmount() })
    host.remove()
  })
})
