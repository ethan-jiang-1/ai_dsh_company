/**
 * 委派树的只读折法（2026-11-15，src↔tests 目录对齐卡：src/lib/delegation/ 的测试家）。
 *
 * 判据：catalog 与 `byId.parentId` 两条来源都能进树（catalog 迟到/缺条目也不丢 child）；
 * 终态优先取 host 投影 `companyDelegationTerminal.lastTurnEnd`，缺时看 `subagentTiming`，
 * 都没有 = unavailable（不把「不知道」当「已完成」）；标签回落 `displayTitle → catalog.label → id 前 8 位`；
 * child 按 `createdAt` 再按 id 稳定排序。
 * 不证明：真会话日志的投影时序（那在 host/delegation 与真入口冒烟）。
 */
import { describe, expect, it } from 'vitest'
import { buildDelegationTree, isLeadDelegationOwner } from '../../../packages/company-pack/src/lib/delegation/delegation-tree.ts'

describe('委派树折算', () => {
  it('root 不在快照里返回空树', () => {
    expect(buildDelegationTree({ byId: {} }, 'root')).toEqual({ root: null, nodes: [], maxDepth: 0 })
  })

  it('catalog 与 parentId 两条来源都进树，深度与先序稳定', () => {
    const tree = buildDelegationTree({
      byId: {
        root: {
          projectionValues: {
            subagentCatalog: [
              { id: 'kid-b', label: 'B', createdAt: 2 },
              { id: 'kid-a', label: 'A', createdAt: 1 },
              { id: 'ghost', label: 'G', createdAt: 3 },
              { id: 'kid-w', label: 'W', mode: 'workflow', createdAt: 4 },
            ],
          },
        },
        'kid-a': { parentId: 'root', origin: 'subagent', running: true },
        'kid-b': { parentId: 'root', origin: 'subagent' },
        // catalog 里没有、只靠 parentId 发现的孙节点
        grand: { parentId: 'kid-a', origin: 'subagent' },
      },
    }, 'root')
    expect(tree.maxDepth).toBe(2)
    expect(tree.nodes.map(node => node.id)).toEqual(['root', 'kid-a', 'grand', 'kid-b', 'ghost', 'kid-w'])
    expect(tree.nodes.find(node => node.id === 'kid-a')?.status).toBe('running')
    expect(tree.nodes.find(node => node.id === 'kid-b')?.status).toBe('inactive')
    expect(tree.nodes.find(node => node.id === 'grand')?.missing).toBe(false)
    expect(tree.nodes.find(node => node.id === 'ghost')?.missing).toBe(true)
    expect(tree.nodes.find(node => node.id === 'kid-a')?.label).toBe('A')
    expect(tree.nodes.find(node => node.id === 'kid-w')?.mode).toBe('workflow')
  })

  it('终态映射：host 投影优先，timing 兜底，缺证据 = unavailable', () => {
    const cases = [
      ['completed', 'completed'],
      ['error', 'failed'],
      ['interrupted', 'interrupted'],
      ['aborted', 'aborted'],
      ['max-tokens', 'max-tokens'],
      ['refusal', 'refusal'],
      ['lost', 'lost'],
    ] as const
    for (const [lastTurnEnd, expected] of cases) {
      const tree = buildDelegationTree({ byId: { root: {}, kid: { parentId: 'root', origin: 'subagent', projectionValues: { companyDelegationTerminal: { lastTurnEnd } } } } }, 'root')
      expect(tree.nodes.find(node => node.id === 'kid')?.terminal).toBe(expected)
    }
    const timingTrue = buildDelegationTree({ byId: { root: {}, kid: { parentId: 'root', origin: 'subagent', projectionValues: { subagentTiming: { lastTurnCompleted: true } } } } }, 'root')
    expect(timingTrue.nodes.find(node => node.id === 'kid')?.terminal).toBe('completed')
    const timingFalse = buildDelegationTree({ byId: { root: {}, kid: { parentId: 'root', origin: 'subagent', projectionValues: { subagentTiming: { lastTurnCompleted: false } } } } }, 'root')
    expect(timingFalse.nodes.find(node => node.id === 'kid')?.terminal).toBe('failed')
    const none = buildDelegationTree({ byId: { root: {}, kid: { parentId: 'root', origin: 'subagent' } } }, 'root')
    expect(none.nodes.find(node => node.id === 'kid')?.terminal).toBe('unavailable')
  })

  // 负例留证 2026-12-05：BUG-555 —— buildDelegationTree 先取 displayTitle 与继承的 agentPreset:'ceo' ⇒ CMO 子会话被标成 CEO + 提示词碎片；本用例红；
  // 按 agentTeam.members 名册覆盖身份后绿。
  it('BUG-555：Lead 的 agentTeam.members 覆盖继承的 ceo 预设，成员名优先于提示词标题', () => {
    const tree = buildDelegationTree({
      byId: {
        'lead-1': {
          displayTitle: '智能电力监控产品立项 MRD PRD',
          projectionValues: {
            agentPreset: 'ceo',
            agentTeam: { members: [{ id: 'cmo-1', name: 'cmo', role: 'teammate', phase: 'active' }] },
            subagentCatalog: [{ id: 'cmo-1', createdAt: 1, mode: 'continuable', label: 'cmo' }],
          },
        },
        'cmo-1': {
          parentId: 'lead-1',
          origin: 'subagent',
          displayTitle: '你是本公司的 **CMO**（市场与',
          projectionValues: { agentPreset: 'ceo' },
        },
      },
    }, 'lead-1')
    const node = tree.nodes.find(item => item.id === 'cmo-1')
    expect(node?.preset).toBe('cmo')
    expect(node?.label).toBe('cmo')

    // Lead/CEO 归属必须被识别为根，而不是回落到 depth>0 子节点。
    expect(isLeadDelegationOwner('lead', tree.root)).toBe(true)
    expect(isLeadDelegationOwner('CEO', tree.root)).toBe(true)
    expect(isLeadDelegationOwner('cmo', tree.root)).toBe(false)
  })

  it('DSH 0.2.2：无 agentTeam.members 时以 subagentCatalog v3 name + 子会话 agentPreset 解析身份，且不把 agent-1 当标题', () => {
    const tree = buildDelegationTree({
      byId: {
        'lead-2': {
          displayTitle: 'Q3 新品评估',
          projectionValues: {
            agentPreset: 'ceo',
            agentTeam: {},
            subagentCatalog: [
              { id: 'eng-1', name: 'vp-eng-q3', createdAt: 1, mode: 'continuable', label: 'VP-Eng Q3' },
              { id: 'cfo-1', name: 'agent-1', createdAt: 2, mode: 'continuable', label: 'CFO' },
              { id: 'sales-missing', name: 'vp-sales-q3', createdAt: 3, mode: 'external', label: 'VP-Sales' },
            ],
          },
        },
        'eng-1': {
          parentId: 'lead-2',
          origin: 'subagent',
          displayTitle: '评估技术边界',
          projectionValues: { agentPreset: 'vp-eng' },
        },
        'cfo-1': {
          parentId: 'lead-2',
          origin: 'subagent',
          displayTitle: '毛利测算',
          projectionValues: { agentPreset: 'cfo' },
        },
      },
    }, 'lead-2')

    const eng = tree.nodes.find(item => item.id === 'eng-1')
    expect(eng?.preset).toBe('vp-eng')
    expect(eng?.label).toBe('vp-eng-q3')

    const cfo = tree.nodes.find(item => item.id === 'cfo-1')
    expect(cfo?.preset).toBe('cfo')
    expect(cfo?.label).toBe('cfo')

    const salesMissing = tree.nodes.find(item => item.id === 'sales-missing')
    expect(salesMissing?.missing).toBe(true)
    expect(salesMissing?.preset).toBe('vp-sales')
    expect(salesMissing?.label).toBe('vp-sales-q3')
    expect(salesMissing?.mode).toBe('external')
  })

  it('标签回落与 preset/mode 取值', () => {
    const tree = buildDelegationTree({
      byId: {
        root: {},
        titled: { parentId: 'root', origin: 'subagent', displayTitle: '标题优先', projectionValues: { agentPreset: 'worker' } },
        catalogued: { parentId: 'root', origin: 'subagent' },
        bare: { parentId: 'root', origin: 'subagent' },
      },
    }, 'root')
    // catalog 条目只对 root 的投影生效；这里没有投影，故 catalogued 用 id 前缀。
    expect(tree.nodes.find(node => node.id === 'titled')?.label).toBe('标题优先')
    expect(tree.nodes.find(node => node.id === 'titled')?.preset).toBe('worker')
    expect(tree.nodes.find(node => node.id === 'catalogued')?.label).toBe('catalogue'.slice(0, 8))
    expect(tree.nodes.find(node => node.id === 'bare')?.mode).toBe('subagent')
  })

  // 负例留证 2026-12-07：BUG-584 —— buildDelegationTree 在 0.2.2 无 agentTeam.members 时先取子会话继承的 agentPreset:'ceo' 再看 subagentCatalog
  // name/label ⇒ CMO 与 VP-Eng 子节点均被错标为 CEO；本用例红；depth>0 优先解析 catalog 角色名后绿。
  it('BUG-584：0.2.2 无 agentTeam.members 时子会话继承 ceo 预设不得压过 subagentCatalog 的真实高管角色', () => {
    const tree = buildDelegationTree({
      byId: {
        'lead-mrd': {
          displayTitle: '委派 CMO 起草 MRD 并评审',
          projectionValues: {
            agentPreset: 'ceo',
            agentTeam: {},
            subagentCatalog: [
              { id: 'kid-cmo', name: 'cmo', label: 'cmo', mode: 'continuable', createdAt: 1 },
              { id: 'kid-vpeng', label: 'VP-Eng', mode: 'continuable', createdAt: 2 },
            ],
          },
        },
        'kid-cmo': {
          parentId: 'lead-mrd',
          origin: 'subagent',
          displayTitle: '你是本公司的 **CMO**（市场与增长负责人）',
          projectionValues: { agentPreset: 'ceo' },
        },
        'kid-vpeng': {
          parentId: 'lead-mrd',
          origin: 'subagent',
          displayTitle: '你是本公司的 **VP-Eng**（研发副总裁）',
          projectionValues: { agentPreset: 'ceo' },
        },
      },
    }, 'lead-mrd')
    expect(tree.nodes.find(n => n.id === 'kid-cmo')?.preset).toBe('cmo')
    expect(tree.nodes.find(n => n.id === 'kid-vpeng')?.preset).toBe('vp-eng')
  })

  // 负例留证 2026-12-07：BUG-598 —— buildDelegationTree 仅读 byId.projectionValues 忽略 projectionsBySession 时本用例红；合并实时投影后绿。
  it('BUG-598：buildDelegationTree 优先合并实时 projectionsBySession 覆盖陈旧 byId.projectionValues', () => {
    const tree = buildDelegationTree({
      byId: {
        'lead-live': {
          displayTitle: '立项动议',
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [],
          },
        },
        'kid-vpeng': {
          parentId: 'lead-live',
          origin: 'subagent',
          running: false,
          projectionValues: {
            agentPreset: 'ceo',
            companyDelegationTerminal: { lastTurnEnd: 'completed' },
          },
        },
      },
      projectionsBySession: {
        'lead-live': {
          values: {
            subagentCatalog: [{ id: 'kid-vpeng', name: 'vp-eng-r2', mode: 'continuable' }],
          },
        },
        'kid-vpeng': {
          values: {
            companyDelegationTerminal: { lastTurnEnd: 'interrupted' },
          },
        },
      },
    }, 'lead-live')
    const kid = tree.nodes.find(n => n.id === 'kid-vpeng')
    expect(kid?.preset).toBe('vp-eng')
    expect(kid?.terminal).toBe('interrupted')

    // 盲审补强：DSH 0.2.2 实时 agentTeam（不含 members）与显式 undefined 键不得抹掉 cold 历史名册与终态
    const treeMixed = buildDelegationTree({
      byId: {
        'lead-mixed': {
          displayTitle: '混合历史动议',
          projectionValues: {
            agentPreset: 'ceo',
            agentTeam: { members: [{ id: 'kid-legacy', name: 'vp-eng' }] },
          },
        },
        'kid-legacy': {
          parentId: 'lead-mixed',
          origin: 'subagent',
          running: false,
          projectionValues: {
            agentPreset: 'ceo',
            companyDelegationTerminal: { lastTurnEnd: 'interrupted' },
          },
        },
      },
      projectionsBySession: {
        'lead-mixed': {
          values: {
            agentTeam: { enabled: true, tasks: [] },
          },
        },
        'kid-legacy': {
          values: {
            companyDelegationTerminal: undefined,
          },
        },
      },
    }, 'lead-mixed')
    const legacyKid = treeMixed.nodes.find(n => n.id === 'kid-legacy')
    expect(legacyKid?.preset).toBe('vp-eng')
    expect(legacyKid?.terminal).toBe('interrupted')
  })

  // 负例留证 2026-12-07：BUG-621 —— buildDelegationTree 的 byId 扫漏未校验 origin==='subagent' ⇒ 带 parentId 但 origin!=='subagent' 且不在
  // subagentCatalog 的普通历史分叉会话混入委派树红；加 origin==='subagent' 过滤后绿。BUG-621
  it('BUG-621：不把普通历史分叉会话（origin!==subagent 且不在 catalog）混入委派树', () => {
    const tree = buildDelegationTree({
      byId: {
        'lead-1': { displayTitle: 'Lead', projectionValues: { agentPreset: 'ceo', subagentCatalog: [{ id: 'sub-1', mode: 'continuable', name: 'vp-eng' }] } },
        'sub-1': { parentId: 'lead-1', origin: 'subagent', running: false },
        'fork-legacy': { parentId: 'lead-1', displayTitle: '历史分叉无 origin' },
        'fork-human': { parentId: 'lead-1', origin: 'human', displayTitle: '普通人工分叉' },
      },
    }, 'lead-1')
    expect(tree.nodes.map(n => n.id)).toEqual(['lead-1', 'sub-1'])
  })

  it('覆盖 agentTeam/catalog 标签回退、resolveSessionDisplayRole、isLeadDelegationOwner 与 resolveSessionEffectiveCwd 链/环边界', async () => {
    const { isLeadDelegationOwner, resolveSessionDisplayRole, resolveSessionEffectiveCwd } = await import('../../../packages/company-pack/src/lib/delegation/delegation-tree.ts')
    expect(isLeadDelegationOwner('', null)).toBe(false)
    expect(isLeadDelegationOwner('other', null)).toBe(false)

    const tree = buildDelegationTree({
      byId: {
        'lead-1': {
          displayTitle: 'Lead',
          projectionValues: {
            agentPreset: 'ceo',
            agentTeam: { members: [{}, { agentId: 'kid-agentid', name: 'CFO-Agent' }] },
            subagentCatalog: [
              { id: 'kid-label', name: 'agent-1', label: 'vp-sales', mode: 'continuable' },
              { id: 'kid-auto', name: 'agent-2', mode: 'one-shot' },
              { id: 'kid-inherit', name: 'agent-3', mode: 'continuable' },
            ],
          },
        },
        'kid-agentid': { parentId: 'lead-1', origin: 'subagent', running: false },
        'kid-label': { parentId: 'lead-1', origin: 'subagent', running: false, projectionValues: { agentPreset: 'subagent' } },
        'kid-auto': { parentId: 'lead-1', origin: 'subagent', running: false, projectionValues: { agentPreset: 'standard' } },
        'kid-inherit': { parentId: 'lead-1', origin: 'subagent', running: false, projectionValues: { agentPreset: 'cmo' } },
      },
    }, 'lead-1')
    expect(tree.nodes.find(n => n.id === 'kid-label')?.preset).toBe('vp-sales')
    expect(tree.nodes.find(n => n.id === 'kid-auto')?.label).toBe('agent-2')
    expect(tree.nodes.find(n => n.id === 'kid-inherit')?.preset).toBe('cmo')
    expect(isLeadDelegationOwner('CEO', tree.root)).toBe(true)
    expect(isLeadDelegationOwner('Lead', { ...(tree.root!), preset: null, label: 'Lead' })).toBe(true)

    const roleStore = {
      byId: {
        'lead-s': { projectionValues: { agentPreset: 'ceo', agentTeam: { members: [{ id: 'kid-team', name: 'coo' }] }, subagentCatalog: [{ id: 'kid-lbl', name: 'agent-1', label: 'vp-sales' }, { id: 'kid-none', name: 'agent-2', label: 'misc-note' }] } },
        'kid-team': { parentSessionId: 'lead-s', projectionValues: { agentPreset: 'subagent' } },
        'kid-lbl': { parentSessionId: 'lead-s', origin: 'subagent', projectionValues: { agentPreset: 'subagent' } },
        'kid-none': { parentSessionId: 'lead-s', origin: 'subagent', projectionValues: { agentPreset: 'cmo' } },
      },
    }
    expect(resolveSessionDisplayRole('kid-team', roleStore)).toBe('coo')
    expect(resolveSessionDisplayRole('kid-lbl', roleStore)).toBe('vp-sales')
    expect(resolveSessionDisplayRole('kid-none', roleStore)).toBe('cmo')

    expect(resolveSessionEffectiveCwd('x', undefined)).toBeUndefined()
    expect(resolveSessionEffectiveCwd('missing', {})).toBeUndefined()
    expect(resolveSessionEffectiveCwd('child', {
      child: { parentSessionId: 'parent' },
      parent: { parentId: 'child' },
    })).toBeUndefined()
    expect(resolveSessionEffectiveCwd('grandchild', {
      grandchild: { parentSessionId: 'mid' },
      mid: { cwd: '/ws/eff' },
    })).toBe('/ws/eff')
  })
})

// 负例留证 2026-12-22：BUG-984 —— delegation-tree 漏看 parentSessionId 且把 cancelled 折叠成 completed/unavailable。
describe('BUG-984：buildDelegationTree 识别 parentSessionId 与 cancelled 终态', () => {
  it('BUG-984：origin=subagent 且仅设 parentSessionId 的子会话入树；cancelled 不报 completed', () => {
    const tree = buildDelegationTree({
      byId: {
        'lead-984': { displayTitle: 'Lead', projectionValues: { agentPreset: 'ceo' } },
        'c1': { parentSessionId: 'lead-984', origin: 'subagent', running: false },
        'c2': {
          parentSessionId: 'lead-984',
          origin: 'subagent',
          running: false,
          projectionValues: { companyDelegationTerminal: { lastTurnEnd: 'cancelled' } },
        },
      },
    }, 'lead-984')
    expect(tree.nodes.map(n => n.id)).toEqual(['lead-984', 'c1', 'c2'])
    expect(tree.nodes.find(n => n.id === 'c2')?.terminal).toBe('aborted')
  })
})

// 负例留证 2026-12-23：BUG-1039 —— buildDelegationTree 提前 .filter(!seen.has) 导致同一 DAG 节点重复挂接。
describe('BUG-1039：buildDelegationTree DAG 去重', () => {
  it('BUG-1039：root 含 [a, b] 且 a 也含 b 时 tree.nodes 每个 id 仅出现一次', () => {
    const tree = buildDelegationTree({
      byId: {
        root: { origin: 'human', running: false },
        a: { origin: 'subagent', parentSessionId: 'root', running: false },
        b: { origin: 'subagent', parentSessionId: 'a', running: false },
      },
      projectionsBySession: {
        root: { values: { subagentCatalog: [{ childId: 'a', createdAt: 1 }, { childId: 'b', createdAt: 2 }] } },
        a: { values: { subagentCatalog: [{ childId: 'b', createdAt: 2 }] } },
      },
    }, 'root')
    const ids = tree.nodes.map(n => n.id)
    expect(ids).toEqual(['root', 'a', 'b'])
    expect(new Set(ids).size).toBe(ids.length)
  })
})
