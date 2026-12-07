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
// 负例留证 2026-12-07：BUG-583 / BUG-584 / BUG-585 —— 若撤除 reconcilePulseDelegations 终态归零、delegation-tree depth>0 名册优先或 mergeExecutiveSeats external 禁推门任一守卫，240 轮随机交错状态机不变量立红；恢复后全绿。
import { describe, expect, it } from 'vitest'
import { buildDelegationTree } from '../../../packages/company-pack/src/lib/delegation/delegation-tree.ts'
import { reconcilePulseDelegations } from '../../../packages/company-pack/src/client/ux/huddle-ribbon.tsx'
import { mergeExecutiveSeats } from '../../../packages/company-pack/src/client/tabs/live-matter-desk.tsx'
import { readPresetOf } from '../../../packages/company-pack/src/client/ui/RoleBadge.tsx'
import {
  createCompanyLocaleRuntime,
  createCompanySlotRuntime,
  contextMenuHook,
  StaticRemoteAccess,
} from '../../support/company-slot-runtime.ts'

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

  it('company-slot-runtime 支持 setSessionProjection({ cold: true }) 冷态写入并导出 DSH 0.2.2 contextMenuHook/StaticRemoteAccess', async () => {
    expect(typeof contextMenuHook).toBe('function')
    expect(typeof StaticRemoteAccess).toBe('function')
    const harness = await createCompanySlotRuntime('zh')
    try {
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
      await harness.dispose()
    }
  })
})
