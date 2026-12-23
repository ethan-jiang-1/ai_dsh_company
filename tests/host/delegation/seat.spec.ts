/** 运行时委派座位矩阵（BUG-076/077/078/079 · DSH 0.2.2）：团队位置来自 agentTeams.isEnabled + subagents.rootOf。 */
// 负例留证 2026-11-11：把 `controlsChildren` 改回 `teamRole !== 'teammate'`（或去掉 childDepth 字段）⇒
// CEO teammate（false 仍对，但字段缺失）与 vp-eng teammate（应 true）用例红；还原 → 10 passed。BUG-079
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import {
  TEAM_SURFACE_TOOLS,
  delegationSeatOf,
  teamRoleOf,
} from '../../../packages/company-pack/src/host/delegation/seat.ts'

interface FakeOptions {
  readonly preset?: string
  readonly teamEnabled?: boolean | Error
  readonly isRoot?: boolean
  readonly parentSession?: string
  readonly depth?: number
}

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

/**
 * 真实 Cordis Context Agent 夹具：提供 0.2.2 `agentTeams.isEnabled` + `subagents.rootOf` + `agentPresets`。
 */
function agentOf(options: FakeOptions = {}): { ctx: Context; session: { header: Record<string, string | number> } } {
  const ctx = new Context()
  disposers.push(() => ctx.fiber.dispose())
  const agent = {
    ctx,
    session: {
      header: {
        ...(options.parentSession === undefined ? {} : { parentSession: options.parentSession }),
        ...(options.depth === undefined ? {} : { delegationDepth: options.depth }),
      },
    },
  }
  if (options.teamEnabled !== undefined) {
    ctx.provide('agentTeams', {
      isEnabled: () => {
        if (options.teamEnabled instanceof Error) throw options.teamEnabled
        return options.teamEnabled
      },
    } as never)
    ;(Reflect.get(ctx, 'provide') as (k: string, v: unknown) => void).call(ctx, 'subagents', {
      rootOf: (a: unknown) => {
        const root = options.isRoot ?? (options.parentSession === undefined)
        return root ? a : { id: 'root-session' }
      },
    })
  }
  if (options.preset !== undefined) {
    ctx.provide('agentPresets', { composedPreset: () => options.preset } as never)
  }
  return agent
}

describe('teamRoleOf', () => {
  it('agentTeams.isEnabled + subagents.rootOf 优先：lead / teammate / 关闭时 undefined', () => {
    expect(teamRoleOf(agentOf({ teamEnabled: true, isRoot: true }))).toBe('lead')
    expect(teamRoleOf(agentOf({ teamEnabled: true, isRoot: false, parentSession: 'root' }))).toBe('teammate')
    expect(teamRoleOf(agentOf({ teamEnabled: false }))).toBeUndefined()
  })

  it('无 agentTeams 服务时用 parentSession 兜底：无 parent = lead，有 parent = undefined', () => {
    expect(teamRoleOf(agentOf({}))).toBe('lead')
    expect(teamRoleOf(agentOf({ parentSession: 'root' }))).toBeUndefined()
  })

  it('isEnabled 抛 UNAUTHORIZED（独立续跑孤儿）返回 undefined 不炸', () => {
    expect(teamRoleOf(agentOf({ teamEnabled: new Error('UNAUTHORIZED'), parentSession: 'root' }))).toBeUndefined()
  })
})

describe('delegationSeatOf', () => {
  it('公司角色 root：lead + collaborate + own children', () => {
    expect(delegationSeatOf(agentOf({ preset: 'ceo', teamEnabled: true }))).toEqual({
      preset: 'ceo', teamRole: 'lead', support: false, teamLead: true, teamCollaborate: true,
      depth: 0, childDepth: 1, canStartChild: true, controlsChildren: true,
    })
  })

  it('support preset：即使处于 Team 树内，也不是 team 座位、不管 child', () => {
    expect(delegationSeatOf(agentOf({ preset: 'worker', teamEnabled: true }))).toEqual({
      preset: 'worker', teamRole: 'lead', support: true, teamLead: false, teamCollaborate: false,
      depth: 0, childDepth: 0, canStartChild: false, controlsChildren: false,
    })
  })

  it('CEO child depth 1：能协作，但 depth 1 下没有可用 child 通道（BUG-079）', () => {
    expect(delegationSeatOf(agentOf({ preset: 'ceo', teamEnabled: true, parentSession: 'root', depth: 1 }))).toEqual({
      preset: 'ceo', teamRole: 'teammate', support: false, teamLead: false, teamCollaborate: true,
      depth: 1, childDepth: 1, canStartChild: false, controlsChildren: false,
    })
  })

  it('vp-eng 命名 child：继承根 Team，depth 1 且 generic child 预算 3，仍有 child 控制（BUG-079）', () => {
    expect(delegationSeatOf(agentOf({ preset: 'vp-eng', teamEnabled: true, parentSession: 'root', depth: 1 }))).toEqual({
      preset: 'vp-eng', teamRole: 'teammate', support: false, teamLead: false, teamCollaborate: true,
      depth: 1, childDepth: 3, canStartChild: true, controlsChildren: true,
    })
  })

  it('未开 Team 的子会话：teamRole=undefined，depth 1 下保留 child 控制面', () => {
    expect(delegationSeatOf(agentOf({ preset: 'vp-eng', teamEnabled: false, parentSession: 'root', depth: 1 }))).toEqual({
      preset: 'vp-eng', teamRole: undefined, support: false, teamLead: false, teamCollaborate: false,
      depth: 1, childDepth: 3, canStartChild: true, controlsChildren: true,
    })
  })

  it('未知 preset：不猜 support，root 仍按 Lead 处理', () => {
    expect(delegationSeatOf(agentOf({ teamEnabled: true }))).toEqual({
      preset: undefined, teamRole: 'lead', support: false, teamLead: true, teamCollaborate: true,
      depth: 0, childDepth: 0, canStartChild: false, controlsChildren: true,
    })
  })

  // 负例留证 2026-12-04：若 delegationSeatOf 对 standard 仅查 !support 而不要求公司角色白名单 ⇒ standard 拿到 teamLead/teamCollaborate=true 并注入公司委派协议，
  // BUG-470 红；白名单限制后绿。BUG-470
  it('BUG-470：standard 与非公司显式 preset 不得成为公司 teamLead / teamCollaborate', () => {
    expect(delegationSeatOf(agentOf({ preset: 'standard', teamEnabled: true }))).toEqual({
      preset: 'standard', teamRole: 'lead', support: false, teamLead: false, teamCollaborate: false,
      depth: 0, childDepth: 0, canStartChild: false, controlsChildren: false,
    })
  })
})

describe('TEAM_SURFACE_TOOLS', () => {
  it('覆盖 DSH 0.2.2 vendor tool-agent-team 四件任务板工具', () => {
    expect([...TEAM_SURFACE_TOOLS].sort()).toEqual([
      'team_task_create', 'team_task_get', 'team_task_list', 'team_task_update',
    ])
  })
})

// 负例留证 2026-12-22：BUG-984 —— 无 parentSession 的 side/subagent 会话被 delegationSeatOf 误判为公司 teamLead。
describe('BUG-984：side/subagent origin 不得升为公司 lead', () => {
  it('BUG-984：header.origin=side 或 subagent 时 teamRole=undefined 且 teamLead=false', () => {
    const sideAgent = {
      ctx: new Context(),
      session: { header: { origin: 'side' } },
    }
    const subAgent = {
      ctx: new Context(),
      session: { header: { origin: 'subagent' } },
    }
    expect(delegationSeatOf(sideAgent, 'ceo').teamLead).toBe(false)
    expect(delegationSeatOf(subAgent, 'ceo').teamLead).toBe(false)
    // 真实 DSH 会给活跃 teammate 设 origin='subagent' + parentSession，必须保持 teamRole='teammate'
    const ctx = new Context()
    ctx.provide('agentTeams', { isEnabled: () => true } as Parameters<typeof ctx.provide>[1])
    ;(Reflect.get(ctx, 'provide') as (k: string, v: unknown) => void).call(ctx, 'subagents', { rootOf: () => ({}) })
    const teammate = { ctx, session: { header: { origin: 'subagent', parentSession: 'root-1' } } }
    expect(delegationSeatOf(teammate, 'cfo').teamRole).toBe('teammate')
    expect(delegationSeatOf(teammate, 'cfo').teamCollaborate).toBe(true)

    // rootOf returning undefined -> teamRole=undefined
    const undefRootCtx = new Context()
    undefRootCtx.provide('agentTeams', { isEnabled: () => true } as Parameters<typeof undefRootCtx.provide>[1])
    ;(Reflect.get(undefRootCtx, 'provide') as (k: string, v: unknown) => void).call(undefRootCtx, 'subagents', { rootOf: () => undefined })
    expect(delegationSeatOf({ ctx: undefRootCtx, session: { header: { parentSession: 'root-1' } } }, 'cfo').teamRole).toBeUndefined()

    // rootOf throwing -> falls back to header.parentSession (undefined => lead, defined => teammate)
    const throwRootCtx = new Context()
    throwRootCtx.provide('agentTeams', { isEnabled: () => true } as Parameters<typeof throwRootCtx.provide>[1])
    ;(Reflect.get(throwRootCtx, 'provide') as (k: string, v: unknown) => void).call(throwRootCtx, 'subagents', { rootOf: () => { throw new Error('root err') } })
    expect(delegationSeatOf({ ctx: throwRootCtx, session: { header: {} } }, 'ceo').teamRole).toBe('lead')
    expect(delegationSeatOf({ ctx: throwRootCtx, session: { header: { parentSession: 'root-1' } } }, 'cfo').teamRole).toBe('teammate')

    // delegationDepthOf accepts numeric string candidate and ignores invalid values
    const depthSeat = delegationSeatOf({ ctx: new Context(), session: { header: { delegationDepth: '2' } }, options: { subagentDepth: -1 } }, 'vp-eng')
    expect(depthSeat.depth).toBe(2)
  })
})
