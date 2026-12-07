// @vitest-environment happy-dom
/**
 * Deterministic randomized property/invariant tests for multi-executive delegation state machines.
 *
 * Proves (keyless, zero extra deps, 320 deterministic interleaved trials):
 * 1. `reconcilePulseDelegations`:
 *    - When all local subagents in `byId` are terminal (`running: false`), `activeCount === 0`;
 *    - When the root session ended in failure (`interrupted`/`failed`/`aborted`/`error`) and is not running,
 *      even unbacked `external` seats and raw fallback delegations stop (`activeCount === 0`, `failedCount > 0`);
 *    - Positive control: when the root session finished Turn 1 normally (`lastTurnEnd: 'completed'`) while
 *      waiting for an async `external` seat or background `bgwf` delegation, `activeCount > 0` is preserved.
 * 2. `buildDelegationTree`: any `depth > 0` subagent carrying a recognizable executive role
 *    in its `subagentCatalog` name or label NEVER falls back to parent `'ceo'` even when
 *    its child session summary inherits `agentPreset: 'ceo'` (BUG-584).
 * 3. `mergeExecutiveSeats`: any `mode: 'external'` catalog node NEVER exposes an openable
 *    local child session push-door (`canPushDoor` / `mode !== 'external'`), regardless of
 *    presence rows or pulse ordering (BUG-585).
 *
 * Does NOT prove: real browser DOM layout or live WebSocket wire delivery (covered by `ui-scene --seeded`).
 */
// 负例留证 2026-12-07：BUG-583 / BUG-584 / BUG-585 —— 若撤除 reconcilePulseDelegations 终态归零、
// delegation-tree depth>0 名册优先或 mergeExecutiveSeats external 禁推门任一守卫，240 轮随机交错状态机不变量立红；恢复后全绿。
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import { buildDelegationTree } from '../../../packages/company-pack/src/lib/delegation/delegation-tree.ts'
import { synthesizeTeamViewFromCatalog } from '../../../packages/company-pack/src/lib/presence/presence.ts'
import { resolveRootSessionId } from '../../../packages/company-pack/src/client/contract/workspace-text.ts'
import { reconcilePulseDelegations } from '../../../packages/company-pack/src/client/ux/huddle-ribbon.tsx'
import { mergeExecutiveSeats } from '../../../packages/company-pack/src/client/tabs/live-matter-desk.tsx'
import { readPresetOf } from '../../../packages/company-pack/src/client/contract/RoleBadge.tsx'
import {
  createCompanyLocaleRuntime,
  createCompanySlotRuntime,
  contextMenuHook,
  StaticRemoteAccess,
} from '../../support/company-slot-runtime.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Lightweight deterministic mulberry32 PRNG (zero third-party dependency, 100% reproducible). */
function createRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)]!
}

const NON_CEO_ROLE_CATALOGS = [
  { role: 'cmo', name: 'vp-cmo', label: 'CMO MRD Draft' },
  { role: 'vp-eng', name: 'vp-eng', label: 'VP-Eng Feasibility' },
  { role: 'cfo', name: 'cfo', label: 'CFO Margin Audit' },
  { role: 'coo', name: 'coo', label: 'COO Operations Check' },
  { role: 'vp-sales', name: 'vp-sales', label: 'VP-Sales Pipeline Review' },
] as const

const TERMINAL_STATES = ['completed', 'interrupted', 'failed', 'aborted'] as const
const FAILURE_TERMINAL_STATES = ['interrupted', 'failed', 'aborted', 'error'] as const

describe('delegation & presence state-machine invariants (320 randomized trials)', () => {
  it('BUG-583：reconcilePulseDelegations 在本地子会话终态或父会话异常终止时停表归零（零暴走计时器）', () => {
    const rng = createRng(0x583_2026)
    for (let trial = 0; trial < 80; trial++) {
      const rootId = `lead-${String(trial)}`
      const childCount = 1 + Math.floor(rng() * 4)
      const parentFailed = rng() > 0.5
      const seats = []
      const byId: Record<string, { readonly running?: boolean; readonly projectionValues?: Record<string, unknown> }> = {
        [rootId]: { running: false },
      }
      let expectedFailed = 0
      for (let i = 0; i < childCount; i++) {
        const childId = `child-${String(trial)}-${String(i)}`
        const terminal = pick(rng, TERMINAL_STATES)
        const role = pick(rng, NON_CEO_ROLE_CATALOGS)
        const isUnbackedExternal = parentFailed && rng() > 0.5
        seats.push({
          id: childId,
          label: role.label,
          status: 'running' as const,
          mode: isUnbackedExternal ? 'external' as const : 'continuable' as const,
          childSessionId: childId,
        })
        if (!isUnbackedExternal) {
          byId[childId] = {
            running: false,
            projectionValues: {
              companyDelegationTerminal: { lastTurnEnd: terminal },
            },
          }
          if (terminal !== 'completed') expectedFailed += 1
        } else {
          expectedFailed += 1
        }
      }
      const pulse = {
        activeDelegations: 1 + Math.floor(rng() * 5),
        activeSince: Date.now() - Math.floor(rng() * 100 * 3600_000) - 60_000,
        lastTurnEnd: parentFailed ? pick(rng, FAILURE_TERMINAL_STATES) : 'completed',
        seats,
      }
      const result = reconcilePulseDelegations(pulse, byId, rootId)
      expect(result.activeCount, `trial=${String(trial)}`).toBe(0)
      expect(result.failedCount, `trial=${String(trial)}`).toBe(expectedFailed)
    }
  })

  it('正例守卫：父会话正常 completed 交棒等待异步 external 席位或后台 bgwf 时保持 activeCount > 0', () => {
    const rng = createRng(0x583_9001)
    for (let trial = 0; trial < 80; trial++) {
      const rootId = `lead-live-${String(trial)}`
      const byId: Record<string, { readonly running?: boolean }> = {
        [rootId]: { running: false },
      }
      if (trial % 2 === 0) {
        // 正常 completed 交棒后，external 子代理仍在远端推进
        const extCount = 1 + Math.floor(rng() * 3)
        const seats = Array.from({ length: extCount }, (_, i) => ({
          id: `ext-${String(trial)}-${String(i)}`,
          label: pick(rng, NON_CEO_ROLE_CATALOGS).label,
          status: 'running' as const,
          mode: 'external' as const,
          childSessionId: `ext-${String(trial)}-${String(i)}`,
        }))
        const result = reconcilePulseDelegations({
          activeDelegations: extCount,
          activeSince: Date.now() - 5_000,
          lastTurnEnd: 'completed',
          seats,
        }, byId, rootId)
        expect(result.activeCount, `trial=${String(trial)}`).toBe(extCount)
        expect(result.failedCount, `trial=${String(trial)}`).toBe(0)
      } else {
        // 正常 completed 交棒后，后台 bgwf 工作流推进中（无 seats/directChildren，走 rawActive 回退）
        const bgCount = 1 + Math.floor(rng() * 3)
        const result = reconcilePulseDelegations({
          activeDelegations: bgCount,
          activeSince: Date.now() - 5_000,
          lastTurnEnd: 'completed',
          seats: [],
        }, byId, rootId)
        expect(result.activeCount, `trial=${String(trial)}`).toBe(bgCount)
        expect(result.failedCount, `trial=${String(trial)}`).toBe(0)
      }
    }
  })

  it('BUG-584：buildDelegationTree 对 depth>0 带名册角色名的子代理绝不回落误标为父级 ceo', () => {
    const rng = createRng(0x584_2026)
    for (let trial = 0; trial < 80; trial++) {
      const childCount = 1 + Math.floor(rng() * 4)
      const rootId = `root-${String(trial)}`
      const catalog: Array<{ id: string; createdAt: number; mode: 'continuable' | 'one-shot' | 'external'; name: string; label: string }> = []
      const byId: Record<string, {
        readonly id: string
        readonly parentId?: string
        readonly running?: boolean
        readonly displayTitle?: string
        readonly projectionValues?: Record<string, unknown>
      }> = {}
      const expectedRoles = new Map<string, string>()

      for (let i = 0; i < childCount; i++) {
        const spec = pick(rng, NON_CEO_ROLE_CATALOGS)
        const childId = `sub-${String(trial)}-${String(i)}`
        const mode = pick(rng, ['continuable', 'one-shot', 'external'] as const)
        const nameSuffix = rng() > 0.5 ? `-${String(i)}` : ''
        catalog.push({
          id: childId,
          createdAt: 1000 + i,
          mode,
          name: `${spec.name}${nameSuffix}`,
          label: spec.label,
        })
        expectedRoles.set(childId, spec.role)
        if (mode !== 'external') {
          byId[childId] = {
            id: childId,
            parentId: rootId,
            displayTitle: `Task ${String(i)}`,
            running: rng() > 0.5,
            projectionValues: {
              agentPreset: 'ceo', // inherited from CEO parent
            },
          }
        }
      }

      byId[rootId] = {
        id: rootId,
        displayTitle: `CEO Motion ${String(trial)}`,
        running: false,
        projectionValues: {
          agentPreset: 'ceo',
          subagentCatalog: catalog,
        },
      }

      const tree = buildDelegationTree({ byId }, rootId)
      const children = tree.nodes.filter(node => node.depth > 0)
      expect(children.length).toBe(childCount)
      for (const child of children) {
        expect(child.preset, `trial=${String(trial)} child=${child.id}`).toBe(expectedRoles.get(child.id))
        expect(child.preset).not.toBe('ceo')
      }
    }
  })

  it('BUG-585：mergeExecutiveSeats 对 mode=external 节点永不暴露可点击本地推门会话', () => {
    const rng = createRng(0x585_2026)
    const { t } = createCompanyLocaleRuntime('zh')
    for (let trial = 0; trial < 80; trial++) {
      const extSpec = pick(rng, NON_CEO_ROLE_CATALOGS)
      const extId = `ext-${String(trial)}`
      const leadId = `root-${String(trial)}`
      const merged = mergeExecutiveSeats({
        rows: [
          {
            id: extId,
            name: extSpec.name,
            displayName: extSpec.label,
            role: 'teammate',
            status: rng() > 0.5 ? 'running' : 'idle',
            statusLabel: '执行中',
            currentTasks: [],
          },
        ],
        treeNodes: [
          {
            id: leadId,
            parentId: null,
            depth: 0,
            preset: 'ceo',
            label: 'CEO',
            mode: null,
            status: 'inactive',
          },
          {
            id: extId,
            parentId: leadId,
            depth: 1,
            preset: extSpec.role,
            label: extSpec.label,
            mode: 'external',
            status: rng() > 0.5 ? 'running' : 'inactive',
          },
        ],
        pulseSeats: [
          {
            id: extId,
            label: extSpec.label,
            status: 'running',
            mode: 'external',
            childSessionId: extId,
          },
        ],
        leadSessionId: leadId,
        t,
      })
      const extSeat = merged.find(seat => seat.roleId === extSpec.role)
      expect(extSeat, `trial=${String(trial)}`).toBeDefined()
      expect(extSeat?.childSessionId, `trial=${String(trial)} external must not expose push-door sessionId`).toBeNull()
    }
  })

  it('company-slot-runtime 支持 setSessionProjection({ cold: true }) 冷态写入，且 StaticRemoteAccess/contextMenuHook 行为生效', async () => {
    const harness = await createCompanySlotRuntime('zh')
    const accessCtx = new Context()
    try {
      const access = new StaticRemoteAccess(accessCtx, action => action === 'session/list')
      let allowedEffects = 0
      let refusedEffects = 0
      const disposeAllowed = access.whenAccess('session/list', () => {
        allowedEffects += 1
        return () => {}
      })
      const disposeRefused = access.whenAccess('workspaceFiles/read', () => {
        refusedEffects += 1
        return () => {}
      })
      expect(access.source('session', 's-cold', 'session/list').getSnapshot()).toBe(true)
      expect(access.source('workspace', 'w-cold', 'workspaceFiles/read').getSnapshot()).toBe(false)
      expect(allowedEffects).toBe(1)
      expect(refusedEffects).toBe(0)
      disposeAllowed()
      disposeRefused()

      const triggered: Array<{ readonly id: string; readonly x: number; readonly y: number }> = []
      const useMenu = contextMenuHook<{ readonly id: string }>((target, point) => {
        triggered.push({ id: target.id, x: point.x, y: point.y })
      })
      const host = document.createElement('div')
      document.body.append(host)
      const root = createRoot(host)
      await act(async () => {
        root.render(createElement('button', {
          type: 'button',
          ...useMenu().getTriggerProps({ id: 'row-cold-022' }),
        }, 'Row'))
      })
      const btn = host.querySelector('button')!
      await act(async () => {
        btn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 19, clientY: 37 }))
      })
      expect(triggered).toEqual([{ id: 'row-cold-022', x: 19, y: 37 }])
      await act(async () => { root.unmount() })
      host.remove()

      const sid = 'sess-cold-022' as Parameters<typeof readPresetOf>[1]
      harness.sessions.list.update((draft) => {
        draft.ids = [sid]
        draft.byId = {
          [sid]: {
            id: sid,
            displayTitle: 'Cold VP-Eng',
            running: false,
            retainedBy: {},
            blank: false,
            updatedAt: Date.now(),
          },
        }
      })
      await harness.setSessionProjection(sid, { agentPreset: 'vp-eng' }, { cold: true })
      const snap = harness.sessions.list.getSnapshot()
      expect(snap.projectionsBySession[sid]).toBeUndefined()
      expect(readPresetOf(harness.sessions.list, sid)).toBe('vp-eng')
      await expect(harness.setSessionProjection('missing-sess', { agentPreset: 'cfo' }, { cold: true })).rejects.toThrow(/not found in sessions\.list\.byId/)
    } finally {
      await accessCtx.fiber.dispose()
      await harness.dispose()
    }
  })

  // 负例留证 2026-12-07：BUG-621 / BUG-622 / BUG-623 / BUG-624 —— reconcilePulseDelegations 仅按 parentId 统计而不经 isSubagentEntry 排除
  // origin:'human' 普通历史分叉时，在 pulseSeats 为空且普通分叉 running:true 场景误报 activeCount=1 红；四位兄弟消费者同源收口后绿。BUG-621 BUG-622 BUG-623 BUG-624
  it('BUG-621/622/623/624：四兄弟同源一致性矩阵（普通分叉剔除 + depth-2 leadOf 收敛 + 继承 ceo 不覆写）', () => {
    const { t } = createCompanyLocaleRuntime('zh')
    const leadId = 'lead-parity-1'
    const ordinaryForkId = 'fork-human-1'
    const cmoChildId = 'sub-cmo-depth1'
    const engGrandChildId = 'sub-eng-depth2'

    const catalog = [
      { id: cmoChildId, createdAt: 100, mode: 'continuable', name: 'vp-cmo', label: 'CMO MRD' },
    ]
    const childCatalog = [
      { id: engGrandChildId, createdAt: 200, mode: 'continuable', name: 'vp-eng', label: 'VP-Eng Audit' },
    ]
    const byId = {
      [leadId]: {
        id: leadId,
        origin: 'human',
        running: false,
        projectionValues: { agentPreset: 'ceo', subagentCatalog: catalog },
      },
      [ordinaryForkId]: {
        id: ordinaryForkId,
        parentId: leadId,
        origin: 'human',
        running: true,
        projectionValues: { agentPreset: 'ceo' },
      },
      [cmoChildId]: {
        id: cmoChildId,
        parentId: leadId,
        origin: 'subagent',
        running: false,
        projectionValues: {
          agentPreset: 'ceo', // DSH 0.2.2 inherited parent preset
          subagentCatalog: childCatalog,
          companyDelegationTerminal: { lastTurnEnd: 'completed' },
        },
      },
      [engGrandChildId]: {
        id: engGrandChildId,
        parentId: cmoChildId,
        origin: 'subagent',
        running: false,
        projectionValues: {
          agentPreset: 'ceo',
          companyDelegationTerminal: { lastTurnEnd: 'completed' },
        },
      },
    }

    // 1. Ordinary fork (`origin: 'human'`, `parentId: leadId`) excluded across ALL consumers (BUG-621)
    const tree = buildDelegationTree({ byId }, leadId)
    expect(tree.nodes.map(n => n.id)).toEqual([leadId, cmoChildId, engGrandChildId])
    expect(tree.maxDepth).toBe(2)
    expect(tree.nodes.find(n => n.id === ordinaryForkId)).toBeUndefined()

    const pulseNoForkSeats = reconcilePulseDelegations(
      { activeDelegations: 0, seats: [], lastTurnEnd: 'completed' },
      byId,
      leadId,
    )
    expect(pulseNoForkSeats.activeCount, 'BUG-621: running ordinary human fork must NOT inflate activeCount').toBe(0)

    // 2. Depth-2 `leadOf` resolves grandchild back to lead, while ordinary fork stops at itself (BUG-622/624)
    expect(resolveRootSessionId(byId, engGrandChildId)).toBe(leadId)
    expect(resolveRootSessionId(byId, cmoChildId)).toBe(leadId)
    expect(resolveRootSessionId(byId, ordinaryForkId)).toBe(ordinaryForkId)

    // 3. Inherited `ceo` preset never overrides CMO/VP-Eng across catalog/tree/seats (BUG-623)
    const cmoTreeNode = tree.nodes.find(n => n.id === cmoChildId)!
    const engTreeNode = tree.nodes.find(n => n.id === engGrandChildId)!
    expect(cmoTreeNode.preset).toBe('cmo')
    expect(engTreeNode.preset).toBe('vp-eng')

    const synthesized = synthesizeTeamViewFromCatalog({
      leadId,
      team: null,
      catalog,
      byId,
    })
    const cmoMember = synthesized?.members?.find(m => m.id === cmoChildId)
    expect(cmoMember?.preset, 'BUG-623: synthesizeTeamViewFromCatalog must not let inherited ceo clobber cmo').toBe('cmo')

    const mergedSeats = mergeExecutiveSeats({
      rows: [
        {
          id: cmoChildId,
          name: cmoMember!.name,
          displayName: cmoMember!.name,
          role: 'teammate',
          status: 'idle',
          statusLabel: '已完成',
          currentTasks: [],
        },
      ],
      treeNodes: tree.nodes,
      pulseSeats: [],
      leadSessionId: leadId,
      t,
    })
    expect(mergedSeats.find(s => s.id === cmoChildId)?.roleId).toBe('cmo')
  })
})
