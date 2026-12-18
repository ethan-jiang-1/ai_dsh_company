/**
 * S1 席位路由 BDD（行为场景）：
 * 证明：六个公司席位行的 provider 表达式按 companySeats 结果路由；服务缺失时表达式返回 undefined
 *       （fail-closed），坏配置时异常不被吞掉；六行都声明 inject: ['companySeats']。
 * 不证明：真实 DSH Loader 的 preset 挂载（checks/lanes/preset.entry.ts 真挂载另证）、真实网络咨询。
 */
import { describe, expect, it } from 'vitest'
import {
  LEGACY_COLLABORATION_SEATS,
  parseCollaborationSeats,
  seatProviderFor,
  type CollaborationSeatsConfig,
} from '../../packages/company-pack/src/lib/company/collaboration-seats.ts'
import { isCordisJsExpr } from '../../tools/lib/core/repo-markdown.ts'
import {
  allRows,
  loadPresetDocWithExpressions,
  pluginConfig,
  resolvePresetExpression,
  type SeatRouterLike,
} from './preset-yaml.ts'

const TOOL_SUBAGENT = '@deepseek-ai/dsh-tool-subagent'

interface SeatRow {
  readonly preset: string
  readonly toolName: string
  readonly seat: string
}

const SEAT_ROWS: readonly SeatRow[] = [
  { preset: 'ceo', toolName: 'vp_eng', seat: 'vp-eng' },
  { preset: 'ceo', toolName: 'vp_sales', seat: 'vp-sales' },
  { preset: 'ceo', toolName: 'vp_cmo', seat: 'cmo' },
  { preset: 'ceo', toolName: 'coo', seat: 'coo' },
  { preset: 'ceo', toolName: 'cfo', seat: 'cfo' },
  { preset: 'vp-eng', toolName: 'vp_cmo', seat: 'cmo' },
]

function seatService(config: CollaborationSeatsConfig): SeatRouterLike {
  return { providerFor: seat => seatProviderFor(config, seat) }
}

function rowFor(preset: string, toolName: string): ReturnType<typeof allRows>[number] {
  const row = allRows(loadPresetDocWithExpressions(preset))
    .find(candidate => candidate.name === TOOL_SUBAGENT && pluginConfig(candidate).toolName === toolName)
  if (row === undefined) throw new Error(`${preset}: 缺 tool-subagent 行 ${toolName}`)
  return row
}

function providerOf(preset: string, toolName: string, seats: SeatRouterLike | undefined): unknown {
  return resolvePresetExpression(pluginConfig(rowFor(preset, toolName)).provider, seats)
}

const collaborationConfig = (): CollaborationSeatsConfig => {
  const parsed = parseCollaborationSeats(JSON.stringify({
    enabled: true,
    self: 'ceo',
    seats: {
      'vp-eng': { mode: 'remote', node: 'vp-eng', url: 'http://127.0.0.1:3171' },
      'vp-sales': { mode: 'remote', node: 'vp-sales', url: 'http://127.0.0.1:3174' },
      cmo: { mode: 'remote', node: 'cmo', url: 'http://127.0.0.1:3173' },
      coo: { mode: 'remote', node: 'coo', url: 'http://127.0.0.1:3175' },
      cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:3172' },
    },
  }))
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.value
}

describe('Scenario: 旧单机公司，六个命名席位行走本地 spawn', () => {
  it('Given 无协作表，When 六个席位行求值，Then 全部 provider 为 spawn', () => {
    const seats = seatService(LEGACY_COLLABORATION_SEATS)
    for (const { preset, toolName } of SEAT_ROWS) {
      expect(providerOf(preset, toolName, seats), `${preset}/${toolName}`).toBe('spawn')
    }
  })
})

describe('Scenario: 协作公司，六个命名席位行按 collaboration.json 走 company-node', () => {
  it('Given 五个角色 remote，When 六个席位行求值，Then 全部 company-node；通用调研行仍是 spawn', () => {
    const seats = seatService(collaborationConfig())
    for (const { preset, toolName } of SEAT_ROWS) {
      expect(providerOf(preset, toolName, seats), `${preset}/${toolName}`).toBe('company-node')
    }
    expect(providerOf('ceo', 'subagent_research', seats)).toBe('spawn')
  })

  it('Given 六个席位行，Then 每行都带 companySeats 注入且 provider 是 !!js 表达式', () => {
    for (const { preset, toolName } of SEAT_ROWS) {
      const row = rowFor(preset, toolName)
      expect(row.inject, `${preset}/${toolName} 缺 inject`).toEqual(['companySeats'])
      expect(isCordisJsExpr(pluginConfig(row).provider), `${preset}/${toolName} provider 不是 !!js`).toBe(true)
    }
  })
})

describe('Scenario: companySeats 服务缺失或配置坏时 fail-closed', () => {
  it('Given 服务未提供，When 求值，Then provider 为 undefined 而不是 spawn', () => {
    expect(providerOf('ceo', 'cfo', undefined)).toBeUndefined()
  })

  it('Given 服务对坏配置抛错，When 求值，Then 异常传播而不是回退 spawn', () => {
    const broken: SeatRouterLike = { providerFor: () => { throw new Error('companySeats unavailable: bad config') } }
    expect(() => providerOf('ceo', 'cfo', broken)).toThrow(/companySeats unavailable/)
  })
})
