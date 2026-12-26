// @vitest-environment happy-dom
/** hunt-desk round-3 probes: seat merging / status headline / counts. */
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh, type CompanyKey } from '../../../../../packages/company-pack/src/client/locales.ts'
import { OpsHubTab } from '../../../../../packages/company-pack/src/client/tabs/company-hub-tabs.tsx'
import { mergeExecutiveSeats } from '../../../../../packages/company-pack/src/client/tabs/live-matter-desk.tsx'
import { createHubSubViewStore, type HubSubViewState } from '../../../../../packages/company-pack/src/client/contract/hub-subview-store.ts'
import { createAttentionRegistry } from '../../../../../packages/company-pack/src/client/contract/attention-registry.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const t = ((key: CompanyKey, params?: Record<string, string | number>) => {
  const raw = zh[key]
  return params === undefined ? raw : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
}) as ComponentProps<typeof OpsHubTab>['t']

function baseRuntime(useSessions: (sel: (s: unknown) => unknown) => unknown) {
  const store = createHubSubViewStore()
  const useTabInfo = () => ({ tab: { id: 'tab-hub', contentId: 'dsh-company-pack/ops' }, layout: 'dock' })
  const useProjection = () => undefined
  const useHubState = (sel: (s: HubSubViewState) => unknown) => sel(store.store.getSnapshot())
  return { store, useTabInfo, useSessions, useProjection, useHubState }
}

function opsProps(rt: ReturnType<typeof baseRuntime>, over: Record<string, unknown> = {}) {
  return {
    sessionId: 's-ops-1',
    useTabInfo: rt.useTabInfo,
    useSessions: rt.useSessions,
    useProjection: rt.useProjection,
    useHubState: rt.useHubState,
    selectSection: vi.fn(),
    floatTab: vi.fn(),
    unfloatTab: vi.fn(),
    t,
    attention: createAttentionRegistry(),
    openSession: vi.fn(),
    openMember: vi.fn(async () => {}),
    openMemberAside: vi.fn(),
    pageHistory: vi.fn(async () => ({ ok: false as const })),
    leadOf: (id: string) => id,
    follow: async function* () {},
    ...over,
  } as unknown as ComponentProps<typeof OpsHubTab>
}

describe('probe A: status headline ignores activeDelegations when any seat exists', () => {
  it('one done seat + active workflow (activeDelegations=1) renders "done" and no timer', async () => {
    const useSessions = (sel: (s: unknown) => unknown) => sel({
      byId: { 's-ops-1': { id: 's-ops-1', running: true } },
      projectionsBySession: {
        's-ops-1': {
          values: {
            agentPreset: 'ceo',
            companySessionPulse: {
              revision: 5,
              activeDelegations: 1,
              delegationCount: 2,
              activeSince: Date.now() - 42_000,
              seats: [
                { id: 'child-done', childSessionId: 'child-done', roleId: 'cfo', label: '财务测算', status: 'done', mode: 'continuable' },
              ],
            },
          },
        },
      },
    })
    const rt = baseRuntime(useSessions)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(OpsHubTab, opsProps(rt, { useSessions, listDrafts: vi.fn(async () => []) })))
    })
    await act(async () => { await Promise.resolve() })
    const statusLine = host.querySelector('[data-ops-section="status"]')?.textContent ?? ''
    const elapsed = host.querySelector('[data-ops-elapsed]')
    console.log('A statusLine=', JSON.stringify(statusLine))
    console.log('A elapsed=', elapsed !== null)
    console.log('A activeDelegations=1, seats=1(done) => expected active/timer; actual:', statusLine.includes(zh['ops.statusDone'].replace('{done}', '1')))
    act(() => root.unmount())
    host.remove()
  })
})

describe('probe B: mergeExecutiveSeats mode fallback', () => {
  it('row + tree node whose mode normalizes to unknown becomes continuable (wrong action/label)', () => {
    const seats = mergeExecutiveSeats({
      rows: [{ id: 'c1', name: 'vp-eng', displayName: 'VP-Eng', role: 'teammate', status: 'running', statusLabel: '执行中', currentTasks: ['x'] }],
      pulseSeats: [],
      treeNodes: [
        { id: 'lead', parentId: null, depth: 0, preset: 'ceo', label: 'CEO', mode: null, status: 'inactive', terminal: 'completed' },
        // DSH 0.2.2: subagentCatalog entry may carry mode 'unknown' (union arm), and tree sets mode from summary.origin ('subagent')
        { id: 'c1', parentId: 'lead', depth: 1, preset: 'vp-eng', label: 'vp-eng', mode: 'unknown', status: 'running', terminal: 'unavailable' },
      ],
      leadSessionId: 'lead',
      t,
    })
    console.log('B seat=', JSON.stringify(seats.find(s => s.id === 'c1')))
    expect(seats.find(s => s.id === 'c1')?.mode).toBe('continuable')

    const treeOnly = mergeExecutiveSeats({
      rows: [],
      pulseSeats: [],
      treeNodes: [
        { id: 'lead', parentId: null, depth: 0, preset: 'ceo', label: 'CEO', mode: null, status: 'inactive', terminal: 'completed' },
        { id: 'c1', parentId: 'lead', depth: 1, preset: 'vp-eng', label: 'vp-eng', mode: 'unknown', status: 'running', terminal: 'unavailable' },
      ],
      leadSessionId: 'lead',
      t,
    })
    console.log('B treeOnly mode=', treeOnly.find(s => s.id === 'c1')?.mode)
  })

  it('row + tree node whose mode is summary.origin subagent (no catalog) becomes continuable', () => {
    const seats = mergeExecutiveSeats({
      rows: [{ id: 'c2', name: 'cfo', displayName: 'CFO', role: 'teammate', status: 'running', statusLabel: '执行中', currentTasks: null }],
      pulseSeats: [],
      treeNodes: [
        { id: 'lead', parentId: null, depth: 0, preset: 'ceo', label: 'CEO', mode: null, status: 'inactive', terminal: 'completed' },
        { id: 'c2', parentId: 'lead', depth: 1, preset: 'cfo', label: 'cfo', mode: 'subagent', status: 'running', terminal: 'unavailable' },
      ],
      leadSessionId: 'lead',
      t,
    })
    console.log('B2 seat mode=', seats.find(s => s.id === 'c2')?.mode)
  })
})

describe('probe C: tree running overrides explicit row failed', () => {
  it('row failed + tree running => running (failure hidden, redispatch gone)', () => {
    const seats = mergeExecutiveSeats({
      rows: [{ id: 'c3', name: 'coo', displayName: 'COO', role: 'teammate', status: 'failed', statusLabel: '失败', currentTasks: null }],
      pulseSeats: [],
      treeNodes: [
        { id: 'lead', parentId: null, depth: 0, preset: 'ceo', label: 'CEO', mode: null, status: 'inactive', terminal: 'completed' },
        { id: 'c3', parentId: 'lead', depth: 1, preset: 'coo', label: 'coo', mode: 'continuable', status: 'running', terminal: 'unavailable' },
      ],
      leadSessionId: 'lead',
      t,
    })
    console.log('C seat=', JSON.stringify(seats.find(s => s.id === 'c3')))
    expect(seats.find(s => s.id === 'c3')?.status).toBe('running')
  })
})

describe('probe E: failed-only seats produce the idle headline', () => {
  it('one failed seat, no running/done => "No active collaboration" (ops.statusIdle)', async () => {
    const useSessions = (sel: (s: unknown) => unknown) => sel({
      byId: { 's-ops-1': { id: 's-ops-1', running: false } },
      projectionsBySession: {
        's-ops-1': {
          values: {
            agentPreset: 'ceo',
            companySessionPulse: {
              revision: 2,
              activeDelegations: 0,
              delegationCount: 1,
              seats: [
                { id: 'child-fail', childSessionId: 'child-fail', roleId: 'cfo', label: '财务测算', status: 'failed', mode: 'continuable' },
              ],
            },
          },
        },
      },
    })
    const rt = baseRuntime(useSessions)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(OpsHubTab, opsProps(rt, { useSessions, listDrafts: vi.fn(async () => []) })))
    })
    await act(async () => { await Promise.resolve() })
    const statusLine = host.querySelector('[data-ops-section="status"]')?.textContent ?? ''
    console.log('E statusLine=', JSON.stringify(statusLine), 'seat-status=', host.querySelector('[data-ops-seat]')?.getAttribute('data-seat-status'))
    expect(statusLine).toContain(zh['ops.statusIdle'])
    act(() => root.unmount())
    host.remove()
  })
})
